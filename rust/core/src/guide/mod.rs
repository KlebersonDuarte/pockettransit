//! Follows a person during a trip and says when to get off. It knows nothing about the
//! phone: it receives positions and the time, and answers what changed.

pub(crate) mod track;

use serde::{Deserialize, Serialize};

use crate::timetable::Coordinate;
use track::{FARTHEST_METERS, Place, Reach, Track};

const WORST_ACCURACY: f64 = 100.0;
const LOST_SECONDS: i64 = 60;
const SILENT_SECONDS: i64 = 10;
const FASTEST: f64 = 35.0;
const NOISE_ROOM: f64 = 40.0;
const BACKWARDS_METERS: f64 = 60.0;
const CORRECTION_SECONDS: i64 = 6;
const JUMP_SECONDS: i64 = 20;
const OPPOSITE_METERS: f64 = 30.0;
const CLEARLY_NEARER_METERS: f64 = 40.0;
const ALERT_METERS: f64 = 400.0;
const DETOUR_METERS: f64 = 2_000.0;
const LEFT_STOP_METERS: f64 = 30.0;
const AT_STOP_METERS: f64 = 60.0;
const STREET_METERS: f64 = 40.0;
const BOARDED_METERS: f64 = 80.0;
const FASTER_THAN_WALKING: f64 = 2.5;
const BUS_SPEED: f64 = 5.0;
const PASSED_METERS: f64 = 250.0;
const PASSED_SECONDS: i64 = 10;
const PASSED_PIECES: u8 = 3;
const FORGET_START_SECONDS: i64 = 30;
const OFF_PATH_SECONDS: i64 = 120;
const SETTLE_SECONDS: i64 = 45;
const END_SECONDS: i64 = 30 * 60;
const LONGEST_WAIT_SECONDS: i64 = 2 * 60 * 60;
const LAST_SECONDS: i64 = 30;

/// Seconds are counted from the midnight that starts the day of the trip.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GuidedTrip {
    pub rides: Vec<GuidedRide>,
    pub destination: Coordinate,
    pub arrival: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GuidedRide {
    pub stops: Vec<GuidedStop>,
    pub path: Vec<Coordinate>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GuidedStop {
    pub position: Coordinate,
    pub second: i64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Reading {
    pub second: i64,
    pub position: Coordinate,
    pub accuracy: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Event {
    GetOff { ride: usize, is_estimated: bool },
    Passed { ride: usize },
    OffPath { ride: usize },
    Over { is_arrival: bool },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Stage {
    /// On the way to the stop of the ride, or waiting there.
    ToStop,
    OnBus,
    ToDestination,
}

/// Where the person could have started to ride.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Start {
    pub second: i64,
    pub along: f64,
    pub position: Coordinate,
}

/// When and where readings started to disagree with the known progress.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Surprise {
    pub second: i64,
    pub along: f64,
}

/// How the person moves away from the stop where they got off.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Leaving {
    pub second: i64,
    pub meters: f64,
    pub fast_pieces: u8,
}

/// Everything needed to continue after the phone closes the application.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Progress {
    pub ride: usize,
    pub stage: Stage,
    pub along: f64,
    /// Seconds behind the timetable.
    pub delay: i64,
    pub last_second: i64,
    pub last_position: Option<Coordinate>,
    pub started_moving: Option<Start>,
    /// Last place that was not accepted yet.
    pub jump: Option<f64>,
    pub surprise: Option<Surprise>,
    pub is_due: bool,
    pub is_at_stop: bool,
    pub alerted_at: Option<i64>,
    pub estimated_alerts: usize,
    pub got_off_at: Option<i64>,
    pub leaving: Option<Leaving>,
    pub away_since: Option<i64>,
    pub is_off_path: bool,
    pub has_passed: bool,
    pub is_over: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct View {
    pub stage: Stage,
    pub ride: usize,
    pub next_stop: usize,
    pub stops_left: usize,
    /// Part of the ride already travelled, from 0 to 1.
    pub ridden: f64,
    /// Unknown until the first position.
    pub meters_left: Option<u32>,
    pub arrival: i64,
    pub is_estimated: bool,
    pub is_off_path: bool,
    pub has_passed: bool,
    pub must_get_off: bool,
    pub is_over: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WrongTrip;

pub struct Guide {
    trip: GuidedTrip,
    tracks: Vec<Track>,
    progress: Progress,
}

/// Where the timetable puts the person.
#[derive(Clone, Copy)]
struct Estimate {
    ride: usize,
    stage: Stage,
    along: f64,
    seconds_left: i64,
}

impl Progress {
    pub fn start(second: i64) -> Self {
        Self {
            ride: 0,
            stage: Stage::ToStop,
            along: 0.0,
            delay: 0,
            last_second: second,
            last_position: None,
            started_moving: None,
            jump: None,
            surprise: None,
            is_due: false,
            is_at_stop: false,
            alerted_at: None,
            estimated_alerts: 0,
            got_off_at: None,
            leaving: None,
            away_since: None,
            is_off_path: false,
            has_passed: false,
            is_over: false,
        }
    }
}

impl Guide {
    pub fn new(trip: GuidedTrip, progress: Progress) -> Result<Self, WrongTrip> {
        let is_ride = |ride: &GuidedRide| {
            ride.stops.len() > 1
                && ride
                    .stops
                    .windows(2)
                    .all(|pair| pair[0].second <= pair[1].second)
        };
        let is_consistent = match progress.stage {
            Stage::ToDestination => progress.ride + 1 == trip.rides.len(),
            Stage::ToStop | Stage::OnBus => progress.ride < trip.rides.len(),
        };
        if trip.rides.is_empty() || !trip.rides.iter().all(is_ride) || !is_consistent {
            return Err(WrongTrip);
        }
        Ok(Self {
            tracks: trip.rides.iter().map(Track::new).collect(),
            trip,
            progress,
        })
    }

    pub fn progress(&self) -> &Progress {
        &self.progress
    }

    pub fn read(&mut self, reading: Reading) -> Vec<Event> {
        let mut events = Vec::new();
        let is_good = (0.0..=WORST_ACCURACY).contains(&reading.accuracy)
            && reading.second >= self.progress.last_second;
        if is_good && !self.progress.is_over {
            self.follow_estimate(reading);
            match self.progress.stage {
                Stage::ToStop => self.wait(reading, &mut events),
                Stage::OnBus => self.ride(reading, &mut events),
                Stage::ToDestination => self.walk(reading, &mut events),
            }
            self.progress.last_second = reading.second;
            self.progress.last_position = Some(reading.position);
        }
        events.extend(self.tick(reading.second));
        events
    }

    /// Must be called now and then, also without a position.
    pub fn tick(&mut self, second: i64) -> Vec<Event> {
        let mut events = Vec::new();
        if self.progress.is_over {
            return events;
        }
        if second > self.expected_arrival() + END_SECONDS {
            self.finish(false, &mut events);
        } else if second - self.progress.last_second > SILENT_SECONDS {
            let estimate = self.estimate(second);
            let track = &self.tracks[estimate.ride];
            let is_close = estimate.stage == Stage::OnBus
                && (is_time(track, estimate.along) || estimate.seconds_left <= LAST_SECONDS);
            let is_new = estimate.ride >= self.progress.estimated_alerts;
            let was_alerted =
                estimate.ride == self.progress.ride && self.progress.alerted_at.is_some();
            if is_close && is_new && !was_alerted {
                self.progress.estimated_alerts = estimate.ride + 1;
                events.push(Event::GetOff {
                    ride: estimate.ride,
                    is_estimated: true,
                });
            }
        }
        events
    }

    pub fn view(&self, second: i64) -> View {
        let progress = &self.progress;
        let is_silent = second - progress.last_second > SILENT_SECONDS;
        // The alert can belong to a part of the trip that comes after the known one.
        let known = progress.ride + usize::from(progress.stage != Stage::ToStop);
        let is_estimated = self.is_lost(second) || (is_silent && progress.estimated_alerts > known);
        let shown = if is_estimated {
            self.estimate(second)
        } else {
            Estimate {
                ride: progress.ride,
                stage: progress.stage,
                along: progress.along,
                seconds_left: 0,
            }
        };
        let track = &self.tracks[shown.ride];
        let ride = &self.trip.rides[shown.ride];
        let last = ride.stops.len() - 1;
        let next_stop = match shown.stage {
            Stage::ToStop => 0,
            Stage::OnBus => track.next_stop(shown.along, LEFT_STOP_METERS),
            Stage::ToDestination => last,
        };
        let target = match shown.stage {
            Stage::ToStop => ride.stops[0].position,
            Stage::OnBus | Stage::ToDestination => self.trip.destination,
        };
        let meters_left = match shown.stage {
            Stage::OnBus => Some(track.length - shown.along),
            _ => progress
                .last_position
                .map(|position| track.meters_to(position, target)),
        };
        let was_alerted = (shown.ride == progress.ride && progress.alerted_at.is_some())
            || (is_silent && progress.estimated_alerts > shown.ride);
        View {
            stage: shown.stage,
            ridden: (shown.along / track.length.max(1.0)).clamp(0.0, 1.0),
            ride: shown.ride,
            next_stop,
            stops_left: last - next_stop,
            meters_left: meters_left.map(|meters| meters.max(0.0).round() as u32),
            arrival: self.expected_arrival(),
            is_estimated,
            is_off_path: progress.is_off_path,
            has_passed: progress.has_passed,
            must_get_off: shown.stage == Stage::OnBus && was_alerted,
            is_over: progress.is_over,
        }
    }

    fn is_lost(&self, second: i64) -> bool {
        second - self.progress.last_second > LOST_SECONDS
    }

    fn wait(&mut self, reading: Reading, events: &mut Vec<Event>) {
        let track = &self.tracks[self.progress.ride];
        let place = track
            .place(reading.position, reading.accuracy, Reach::anywhere())
            .filter(|place| place.away <= STREET_METERS + reading.accuracy)
            .map(|place| place.along);
        if let Some(along) = place.filter(|_| self.has_boarded(reading, place)) {
            self.progress.stage = Stage::OnBus;
            self.progress.started_moving = None;
            self.progress.jump = None;
            self.progress.alerted_at = None;
            self.progress.estimated_alerts = self.progress.ride;
            self.progress.got_off_at = None;
            self.progress.leaving = None;
            self.progress.has_passed = false;
            self.moved(reading.second, along, along, events);
        } else if self.is_leaving_with_the_next(place) {
            self.progress.leaving = None;
        } else {
            self.notice_passing(reading, events);
        }
    }

    fn is_leaving_with_the_next(&self, place: Option<f64>) -> bool {
        place
            .zip(self.progress.started_moving)
            .is_some_and(|(along, start)| along > start.along + LEFT_STOP_METERS)
    }

    /// Moves along the path faster than a person walks, without jumps.
    fn has_boarded(&mut self, reading: Reading, place: Option<f64>) -> bool {
        let room = self.room(reading, self.progress.last_second);
        let before = std::mem::replace(&mut self.progress.jump, place);
        let Some(along) = place else {
            self.progress.started_moving = None;
            return false;
        };
        let is_continuous = before.is_some_and(|before| (along - before).abs() <= room);
        let start = self
            .progress
            .started_moving
            .filter(|start| is_continuous && along >= start.along);
        let here = Start {
            second: reading.second,
            along,
            position: reading.position,
        };
        let Some(start) = start else {
            self.progress.started_moving = Some(here);
            return false;
        };
        let elapsed = (reading.second - start.second).max(1) as f64;
        let is_fast = (along - start.along) / elapsed >= FASTER_THAN_WALKING;
        if !is_fast && reading.second - start.second > FORGET_START_SECONDS {
            self.progress.started_moving = Some(here);
        }
        let moved = along.min(before.unwrap_or(start.along)) - start.along;
        let straight = self.tracks[self.progress.ride].meters_to(reading.position, start.position);
        is_fast && moved.min(straight) >= BOARDED_METERS
    }

    /// Farthest that a bus can go since a moment.
    fn room(&self, reading: Reading, since: i64) -> f64 {
        let elapsed = (reading.second - since) as f64;
        elapsed * FASTEST + NOISE_ROOM + reading.accuracy
    }

    fn ride(&mut self, reading: Reading, events: &mut Vec<Event>) {
        let ride = self.progress.ride;
        let track = &self.tracks[ride];
        let room = self.room(reading, self.progress.last_second);
        let known = self.progress.along;
        let known_since = self.progress.delay + track.second_at(known);
        let to_stop = track.meters_to(reading.position, self.last_stop(ride));
        let expected = if reading.second - self.progress.last_second > SILENT_SECONDS {
            track.along_at(reading.second - self.progress.delay)
        } else {
            known
        };
        let find = |least: f64, most: f64| {
            let reach = Reach {
                expected: expected.max(known),
                least,
                most,
            };
            track.place(reading.position, reading.accuracy, reach)
        };
        let forward = find(
            known - BACKWARDS_METERS,
            known + self.room(reading, known_since),
        );
        let surprise = find(0.0, f64::INFINITY).filter(|place| {
            forward.is_none_or(|forward| place.away + CLEARLY_NEARER_METERS < forward.away)
        });
        let before = self.progress.jump.take();
        if let Some(Place { along, .. }) = surprise {
            let agrees = before.is_some_and(|before| (along - before).abs() <= room);
            let first = self
                .progress
                .surprise
                .filter(|_| agrees)
                .unwrap_or(Surprise {
                    second: reading.second,
                    along,
                });
            self.progress.surprise = Some(first);
            self.progress.jump = Some(along);
            let patience = if along < known {
                CORRECTION_SECONDS
            } else {
                JUMP_SECONDS
            };
            let believed = if reading.second - first.second < patience {
                None
            } else if along >= first.along {
                Some(along)
            } else if along <= first.along - OPPOSITE_METERS {
                let (least, most) = if along < known {
                    (known, f64::INFINITY)
                } else {
                    (0.0, known)
                };
                find(least, most)
                    .filter(|place| place.away <= STREET_METERS + reading.accuracy)
                    .map(|place| place.along)
            } else {
                None
            };
            if let Some(along) = believed {
                self.on_path(reading.second, along, along, events);
            }
        } else if let Some(Place { along, .. }) = forward {
            self.on_path(reading.second, along, along.max(known), events);
        } else {
            self.progress.surprise = None;
            self.stray(reading, to_stop, events);
        }
        let left = self.tracks[ride].length - self.progress.along;
        let can_be_there = left <= ALERT_METERS || self.progress.away_since.is_some();
        let is_there = left <= AT_STOP_METERS || (can_be_there && to_stop <= AT_STOP_METERS);
        let is_at_stop = self.progress.alerted_at.is_some() && is_there;
        let was_at_stop = std::mem::replace(&mut self.progress.is_at_stop, is_at_stop);
        if is_at_stop && was_at_stop {
            self.get_off(reading.second);
        }
    }

    fn stray(&mut self, reading: Reading, to_stop: f64, events: &mut Vec<Event>) {
        let ride = self.progress.ride;
        let since = *self.progress.away_since.get_or_insert(reading.second);
        let boarding = self.trip.rides[ride].stops[0].position;
        let from_boarding = self.tracks[ride].meters_to(reading.position, boarding);
        if from_boarding <= FARTHEST_METERS && self.progress.alerted_at.is_none() {
            self.return_to_stop();
            return;
        }
        let left = self.tracks[ride].length - self.progress.along;
        if to_stop <= ALERT_METERS
            && left <= DETOUR_METERS
            && reading.second - since >= CORRECTION_SECONDS
        {
            self.alert(reading.second, events);
        }
        if reading.second - since < OFF_PATH_SECONDS || self.progress.is_off_path {
            return;
        }
        if self.progress.alerted_at.is_some() {
            self.get_off(reading.second);
        } else {
            self.progress.is_off_path = true;
            events.push(Event::OffPath { ride });
        }
    }

    /// The bus that seemed to leave was not this one.
    fn return_to_stop(&mut self) {
        self.progress.stage = Stage::ToStop;
        self.progress.along = 0.0;
        self.progress.is_due = false;
        self.progress.estimated_alerts = self.progress.ride;
        self.progress.away_since = None;
        self.progress.is_off_path = false;
    }

    fn on_path(&mut self, second: i64, seen: f64, along: f64, events: &mut Vec<Event>) {
        self.progress.surprise = None;
        self.progress.jump = None;
        self.progress.away_since = None;
        self.progress.is_off_path = false;
        self.moved(second, seen, along, events);
    }

    /// Two readings in a row must be close to the stop, because one can be a jump.
    fn moved(&mut self, second: i64, seen: f64, along: f64, events: &mut Vec<Event>) {
        let track = &self.tracks[self.progress.ride];
        self.progress.along = along;
        self.progress.delay = second - track.second_at(along);
        let is_due = is_time(track, seen);
        let was_due = std::mem::replace(&mut self.progress.is_due, is_due);
        if is_due && was_due {
            self.alert(second, events);
        } else if !is_due && !was_due && self.progress.alerted_at.is_none() {
            // The estimate came too early, and its alert is still needed.
            self.progress.estimated_alerts = self.progress.ride;
        }
    }

    fn alert(&mut self, second: i64, events: &mut Vec<Event>) {
        if self.progress.alerted_at.is_none() {
            self.progress.alerted_at = Some(second);
            events.push(Event::GetOff {
                ride: self.progress.ride,
                is_estimated: false,
            });
        }
    }

    fn get_off(&mut self, second: i64) {
        let progress = &mut self.progress;
        progress.got_off_at = Some(second);
        progress.alerted_at = None;
        progress.is_due = false;
        progress.is_at_stop = false;
        progress.started_moving = None;
        progress.leaving = None;
        progress.away_since = None;
        progress.jump = None;
        progress.surprise = None;
        progress.is_off_path = false;
        if progress.ride + 1 < self.trip.rides.len() {
            progress.ride += 1;
            progress.along = 0.0;
            progress.stage = Stage::ToStop;
        } else {
            progress.stage = Stage::ToDestination;
        }
    }

    fn walk(&mut self, reading: Reading, events: &mut Vec<Event>) {
        self.notice_passing(reading, events);
        let track = &self.tracks[self.progress.ride];
        let is_there = track.meters_to(reading.position, self.trip.destination) <= AT_STOP_METERS;
        let is_settled = self
            .progress
            .got_off_at
            .is_none_or(|second| reading.second - second >= SETTLE_SECONDS);
        if is_there
            && is_settled
            && !self
                .progress
                .leaving
                .is_some_and(|leaving| leaving.fast_pieces > 0)
        {
            self.finish(true, events);
        }
    }

    /// The bus went on with the person inside.
    fn notice_passing(&mut self, reading: Reading, events: &mut Vec<Event>) {
        if self.progress.got_off_at.is_none() {
            return;
        }
        let ride = match self.progress.stage {
            Stage::ToDestination => self.progress.ride,
            Stage::ToStop | Stage::OnBus => self.progress.ride - 1,
        };
        let meters = self.tracks[ride].meters_to(reading.position, self.last_stop(ride));
        if meters <= AT_STOP_METERS {
            self.progress.has_passed = false;
            self.progress.leaving = None;
            return;
        }
        let before = self.progress.leaving;
        let elapsed = before.map_or(0, |before| reading.second - before.second);
        if before.is_some() && elapsed < PASSED_SECONDS {
            return;
        }
        let is_fast =
            before.is_some_and(|before| (meters - before.meters) / elapsed as f64 >= BUS_SPEED);
        let fast_pieces = before
            .filter(|_| is_fast)
            .map_or(0, |before| before.fast_pieces.saturating_add(1));
        self.progress.leaving = Some(Leaving {
            second: reading.second,
            meters,
            fast_pieces,
        });
        if fast_pieces >= PASSED_PIECES && meters > PASSED_METERS && !self.progress.has_passed {
            self.progress.has_passed = true;
            events.push(Event::Passed { ride });
        }
    }

    fn finish(&mut self, is_arrival: bool, events: &mut Vec<Event>) {
        self.progress.is_over = true;
        events.push(Event::Over { is_arrival });
    }

    fn last_stop(&self, ride: usize) -> Coordinate {
        let stops = &self.trip.rides[ride].stops;
        stops[stops.len() - 1].position
    }

    /// Seconds of delay of a later ride, when the one before arrives late.
    fn delay_after(&self, ride: usize, delay: i64) -> i64 {
        (self.tracks[ride - 1].arrival() + delay - self.tracks[ride].departure()).max(0)
    }

    /// Seconds that the person has already waited for a late bus.
    fn waited(&self) -> i64 {
        let progress = &self.progress;
        if progress.last_position.is_none() {
            return 0;
        }
        (progress.last_second - self.tracks[progress.ride].departure()).max(0)
    }

    fn expected_arrival(&self) -> i64 {
        let last = self.tracks.len() - 1;
        let walk = self.trip.arrival - self.tracks[last].arrival();
        let progress = &self.progress;
        if progress.stage == Stage::ToDestination {
            return progress.got_off_at.unwrap_or(progress.last_second) + walk;
        }
        let mut delay = match progress.stage {
            Stage::OnBus => progress.delay,
            _ => {
                let before = match progress.ride {
                    0 => 0,
                    ride => self.delay_after(ride, progress.delay),
                };
                before.max(self.waited().min(LONGEST_WAIT_SECONDS))
            }
        };
        for ride in progress.ride + 1..self.tracks.len() {
            delay = self.delay_after(ride, delay);
        }
        self.trip.arrival + delay
    }

    /// Continues from the last known point with the speed of the timetable.
    fn estimate(&self, second: i64) -> Estimate {
        let progress = &self.progress;
        if progress.stage == Stage::ToDestination {
            return Estimate {
                ride: progress.ride,
                stage: Stage::ToDestination,
                along: progress.along,
                seconds_left: 0,
            };
        }
        let mut delay = match progress.stage {
            Stage::OnBus => progress.delay,
            _ => self.waited(),
        };
        for ride in progress.ride..self.tracks.len() {
            let track = &self.tracks[ride];
            if ride > progress.ride {
                delay = self.delay_after(ride, delay);
            }
            let is_riding = ride == progress.ride && progress.stage == Stage::OnBus;
            if second - delay < track.departure() && !is_riding {
                return Estimate {
                    ride,
                    stage: Stage::ToStop,
                    along: 0.0,
                    seconds_left: 0,
                };
            }
            if second - delay < track.arrival() {
                let along = track.along_at(second - delay);
                return Estimate {
                    ride,
                    stage: Stage::OnBus,
                    along: if is_riding {
                        along.max(progress.along)
                    } else {
                        along
                    },
                    seconds_left: track.arrival() + delay - second,
                };
            }
        }
        let last = self.tracks.len() - 1;
        Estimate {
            ride: last,
            stage: Stage::ToDestination,
            along: self.tracks[last].length,
            seconds_left: 0,
        }
    }

    /// After a long silence the person can already be in a later part of the trip.
    fn follow_estimate(&mut self, reading: Reading) {
        if !self.is_lost(reading.second) {
            return;
        }
        let estimate = self.estimate(reading.second);
        let is_ahead = estimate.ride > self.progress.ride
            || (estimate.stage == Stage::ToDestination
                && self.progress.stage != Stage::ToDestination);
        let is_still_here = self.tracks[self.progress.ride]
            .place(
                reading.position,
                reading.accuracy,
                Reach {
                    least: self.progress.along,
                    ..Reach::anywhere()
                },
            )
            .is_some();
        if is_ahead && !is_still_here {
            while self.progress.ride < estimate.ride {
                self.get_off(reading.second);
            }
            if estimate.stage == Stage::ToDestination {
                self.get_off(reading.second);
            }
        }
    }
}

fn is_time(track: &Track, along: f64) -> bool {
    along >= track.previous_stop() + LEFT_STOP_METERS || track.length - along <= ALERT_METERS
}
