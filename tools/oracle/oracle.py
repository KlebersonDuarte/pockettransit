"""Independent route calculator, only for tests.

It uses the Connection Scan algorithm over profiles, from the last departure to the first,
and shares no code with the Rust core, which uses RAPTOR.
"""

import argparse
import collections
import datetime
import math
import pathlib
import random
import sys
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from numba import njit

sys.path.append(str(pathlib.Path(__file__).resolve().parents[1]))
from check_package import EPOCH, read_package, table, timetable_of  # noqa: E402

DAY = 86_400
WINDOW = 7_200
LONGEST = 4 * 3_600
RIDES = 4
NEVER = 2**30


def meters(lat, lon, lats, lons):
    """Walking distance, 1.3 times the straight line, in whole meters."""
    lat, lon, lats, lons = map(np.radians, (lat, lon, lats, lons))
    chord = (
        np.sin((lats - lat) / 2) ** 2
        + np.cos(lat) * np.cos(lats) * np.sin((lons - lon) / 2) ** 2
    )
    return np.floor(2 * 6_371_008.8 * np.arcsin(np.sqrt(chord)) * 1.3 + 0.5).astype(np.int64)


def millionths(degrees):
    """Six decimal places, as in the package, with a half away from zero."""
    scaled = np.array(degrees) * 1e6
    return np.trunc(scaled + np.copysign(0.5, scaled)) / 1e6


def walk_seconds(distance):
    return -(-distance * 5 // 6)


def easter(year):
    a, b, c = year % 19, year // 100, year % 100
    d, e, f = b // 4, b % 4, (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    week = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * week) // 451
    month, day = divmod(h + week - 7 * m + 114, 31)
    return datetime.date(year, month, day + 1)


def is_holiday(day):
    fixed = {(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (11, 20), (12, 25)}
    good_friday = easter(day.year) - datetime.timedelta(2)
    return (day.month, day.day) in fixed or day == good_friday


class City:
    def __init__(self, timetable, package):
        archive = zipfile.ZipFile(timetable)
        self.first, self.last, self.trips = read_package(timetable_of(package))
        self.described = self.find_described(archive)
        used = {stop for trip in self.trips.values() for stop, _, _ in trip[3]}
        rows = [row for row in table(archive, "stops.txt") if row["stop_id"] in used]
        self.names = [row["stop_id"] for row in rows]
        self.index = {name: index for index, name in enumerate(self.names)}
        self.lats = millionths([float(row["stop_lat"]) for row in rows])
        self.lons = millionths([float(row["stop_lon"]) for row in rows])
        self.links = self.find_links()
        self.rows, self.services = self.find_connections()

    def find_described(self, archive):
        """Dates with exceptions. On a holiday, they must stop half of the usual trips."""
        changes = {}
        for row in table(archive, "calendar_dates.txt"):
            date = datetime.datetime.strptime(row["date"], "%Y%m%d").date()
            changes.setdefault((date - EPOCH).days, []).append(row)
        usual = {row["service_id"]: row for row in table(archive, "calendar.txt")}
        trips = collections.Counter(
            row["service_id"]
            for row in table(archive, "trips.txt")
            if row["trip_id"] in self.trips
        )

        def is_described(day, rows):
            date = EPOCH + datetime.timedelta(day)
            if date.weekday() == 6 or not is_holiday(date):
                return True
            name, text = date.strftime("%A").lower(), date.strftime("%Y%m%d")
            running = {
                service
                for service, row in usual.items()
                if row[name] == "1" and row["start_date"] <= text <= row["end_date"]
            }
            stopped = {row["service_id"] for row in rows if row["exception_type"] == "2"}
            return 2 * sum(trips[one] for one in running & stopped) >= sum(
                trips[one] for one in running
            )

        return {day for day, rows in changes.items() if is_described(day, rows)}

    def find_links(self):
        starts, others, seconds = [0], [], []
        for index in range(len(self.names)):
            distance = meters(self.lats[index], self.lons[index], self.lats, self.lons)
            near = np.flatnonzero(distance <= 400)
            near = near[near != index]
            others.append(near)
            seconds.append(walk_seconds(distance[near]))
            starts.append(starts[-1] + len(near))
        return tuple(
            np.array(values, dtype=np.int64)
            for values in (starts, np.concatenate(others), np.concatenate(seconds))
        )

    def near(self, place):
        distance = meters(*place, self.lats, self.lons)
        return {int(stop): int(distance[stop]) for stop in np.flatnonzero(distance <= 1_000)}

    def covers(self, place):
        margin = 1_000 / 111_195
        lat, lon = place
        wider = margin / max(math.cos(math.radians(lat)), 0.01)
        return (
            self.lats.min() - margin <= lat <= self.lats.max() + margin
            and self.lons.min() - wider <= lon <= self.lons.max() + wider
        )

    def used_day(self, day, holiday):
        """Date whose services are used for a day."""
        date = EPOCH + datetime.timedelta(day)
        valid = self.first <= day <= self.last
        if day in self.described or (valid and not is_holiday(date)):
            return day
        weekday = 6 if is_holiday(date) and holiday == "sunday" else date.weekday()
        if valid and holiday == "weekday":
            return day
        limit = min(max(day, self.first), self.last)
        dates = [
            other
            for other in range(self.first, self.last + 1)
            if (EPOCH + datetime.timedelta(other)).weekday() == weekday
            and other not in self.described
            and not is_holiday(EPOCH + datetime.timedelta(other))
        ]
        before = [other for other in dates if other <= limit]
        after = [other for other in dates if other > limit]
        near_before = before[-1] if before else None
        near_after = after[0] if after else None
        if near_before is None or near_after is None:
            return near_before if near_before is not None else near_after
        weeks_before = (limit - near_before) // 7
        weeks_after = (near_after - limit - 1) // 7
        return near_before if weeks_before <= weeks_after else near_after

    def find_connections(self):
        """Movements between two stops, in order of departure, and the days of each one."""
        services, parts = {}, []
        for number, trip in enumerate(self.trips.values()):
            _, _, _, calls, times, days = trip
            service, _ = services.setdefault(id(days), (len(services), days))
            times = np.array(times, np.int32)
            stops = np.array(
                [(self.index[stop], board, leave) for stop, board, leave in calls], np.int32
            )
            part = np.empty((len(calls) - 1, 9), np.int32)
            part[:, 0], part[:, 5] = times[:-1, 1], times[1:, 0]
            part[:, 1], part[:, 2] = np.arange(len(calls) - 1), number
            part[:, 3], part[:, 4] = stops[:-1, 0], stops[1:, 0]
            part[:, 6], part[:, 7], part[:, 8] = stops[:-1, 1], stops[1:, 2], service
            parts.append(part)
        rows = np.concatenate(parts)
        return in_order(rows), [days for _, days in services.values()]

    def between(self, day, holiday, earliest, latest):
        parts = []
        first = earliest // DAY - 2
        for offset in range(first, latest // DAY + 1):
            used = self.used_day(day + offset, holiday)
            runs = np.array([used in days for days in self.services])
            start, end = np.searchsorted(
                self.rows[:, 0], [earliest - offset * DAY, latest - offset * DAY + 1]
            )
            part = self.rows[start:end]
            part = part[runs[part[:, 8]]]
            part[:, [0, 5]] += offset * DAY
            part[:, 2] += (offset - first) * len(self.trips)
            parts.append(part)
        return in_order(np.concatenate(parts)), len(parts) * len(self.trips)


def in_order(rows):
    key = rows[:, 0].astype(np.int64) * 1_024 + rows[:, 1]
    return rows[np.argsort(key, kind="stable")]


@njit(cache=True, nogil=True)
def add(times, ends, count, stop, time, end):
    """Keeps, for each stop, the best ends of those who can wait until each time."""
    size = count[stop]
    at = size
    while at > 0 and times[stop, at - 1] < time:
        at -= 1
    is_useful = False
    for rides in range(RIDES):
        if end[rides] < (ends[stop, at - 1, rides] if at > 0 else NEVER):
            is_useful = True
    if not is_useful:
        return True
    if at > 0 and times[stop, at - 1] == time:
        at -= 1
    else:
        if size == times.shape[1]:
            return False
        for index in range(size, at, -1):
            times[stop, index] = times[stop, index - 1]
            ends[stop, index] = ends[stop, index - 1]
        times[stop, at] = time
        for rides in range(RIDES):
            ends[stop, at, rides] = ends[stop, at - 1, rides] if at > 0 else NEVER
        count[stop] += 1
    for index in range(at, count[stop]):
        for rides in range(RIDES):
            ends[stop, index, rides] = min(ends[stop, index, rides], end[rides])
    return True


@njit(cache=True, nogil=True)
def scan(rows, trips, starts, others, seconds, walk_from, walk_to, start_range, end_range, buffers):
    """Every useful start and end, for one to four buses."""
    times, ends, count, journeys = buffers
    count[:] = 0
    on_board = np.full((trips, RIDES), NEVER, np.int32)
    found = 0
    for index in range(len(rows) - 1, -1, -1):
        departure, _, trip, origin, target, arrival, can_board, can_leave, _ = rows[index]
        best = on_board[trip]
        if can_leave:
            if walk_to[target] >= 0:
                end = arrival + walk_to[target]
                if end_range[0] <= end <= end_range[1]:
                    for rides in range(RIDES):
                        best[rides] = min(best[rides], end)
            low, high = 0, count[target]
            while low < high:
                middle = (low + high) // 2
                if times[target, middle] >= arrival:
                    low = middle + 1
                else:
                    high = middle
            if low > 0:
                for rides in range(1, RIDES):
                    best[rides] = min(best[rides], ends[target, low - 1, rides - 1])
        if not can_board or best[RIDES - 1] == NEVER:
            continue
        if walk_from[origin] >= 0:
            start = departure - walk_from[origin]
            if start_range[0] <= start <= start_range[1]:
                for rides in range(RIDES):
                    if best[rides] < NEVER:
                        if found == len(journeys):
                            return -1
                        journeys[found, 0] = start
                        journeys[found, 1] = best[rides]
                        journeys[found, 2] = rides
                        found += 1
        if not add(times, ends, count, origin, departure - 120, best):
            return -1
        for link in range(starts[origin], starts[origin + 1]):
            time = departure - 120 - seconds[link]
            if not add(times, ends, count, others[link], time, best):
                return -1
    return found


class Oracle:
    def __init__(self, city):
        self.city = city
        self.grow(512)

    def grow(self, capacity):
        stops = len(self.city.names)
        self.capacity = capacity
        self.buffers = (
            np.empty((stops, capacity), np.int32),
            np.empty((stops, capacity, RIDES), np.int32),
            np.empty(stops, np.int64),
            np.empty((capacity * 1_000, 3), np.int64),
        )

    def answer(self, search):
        start, end = search["from"], search["to"]
        if not self.city.covers(start):
            return "OriginOutsideCity", []
        if not self.city.covers(end):
            return "DestinationOutsideCity", []
        distance = int(meters(*start, *end))
        can_walk = distance <= 1_000
        near = self.city.near(start), self.city.near(end)
        if not can_walk and not near[0]:
            return "NoStopNearOrigin", []
        if not can_walk and not near[1]:
            return "NoStopNearDestination", []
        for window in range(1 if can_walk else 12):
            options = self.window(search, near, window)
            options = [
                option
                for option in options
                if option[1] - option[0] <= LONGEST
                and not (can_walk and option[1] - option[0] >= walk_seconds(distance))
            ]
            if options:
                return ("later" if window else "options"), options
        return ("WalkIsBetter" if can_walk else "NoService"), []

    def window(self, search, near, window):
        city = self.city
        asked = search["second"]
        anything = np.array([-NEVER, NEVER])
        if search["when"] == "leave":
            low = asked + window * WINDOW + (window > 0)
            high = asked + (window + 1) * WINDOW
            limits = np.array([low, high]), anything
            earliest, latest = low, high + LONGEST
        else:
            low = asked - (window + 1) * WINDOW
            high = asked - window * WINDOW - (window > 0)
            limits = anything, np.array([low, high])
            earliest, latest = low - LONGEST, high
        walks = []
        for stops in near:
            walk = np.full(len(city.names), -1, np.int64)
            for stop, distance in stops.items():
                walk[stop] = walk_seconds(distance)
            walks.append(walk)
        rows, trips = city.between(search["day"], search["holiday"], earliest, latest)
        while True:
            found = scan(rows, trips, *city.links, *walks, *limits, self.buffers)
            if found >= 0:
                break
            self.grow(self.capacity * 2)
        journeys = {tuple(map(int, row)) for row in self.buffers[3][:found]}
        return best(journeys)


def best(journeys):
    """Journeys that no other beats: later start, earlier end and fewer buses."""
    kept, ends = [], [NEVER] * RIDES
    for start, end, rides in sorted(journeys, key=lambda item: (-item[0], item[1], item[2])):
        if end < min(ends[: rides + 1]):
            ends[rides] = end
            kept.append((start, end, rides))
    return sorted(kept)


def read_searches(path):
    for line in path.read_text().splitlines():
        *places, date, second, when, holiday = line.split("\t")
        a, b, c, d = map(float, places)
        yield {
            "from": (a, b),
            "to": (c, d),
            "day": (datetime.date.fromisoformat(date) - EPOCH).days,
            "second": int(second),
            "when": when,
            "holiday": holiday,
        }


def create_searches(city, count, seed):
    """Most start and end near stops, in any hour, with holidays and dates after the end."""
    chance = random.Random(seed)
    first = max(city.first, (datetime.date(2026, 12, 1) - EPOCH).days)
    last = min(city.last, first + 365)
    holidays = [
        day for day in range(first, last) if is_holiday(EPOCH + datetime.timedelta(day))
    ]
    box = city.lats.min(), city.lats.max(), city.lons.min(), city.lons.max()

    def place(near=None):
        if near is None and chance.random() < 0.05:
            return chance.uniform(*box[:2]), chance.uniform(*box[2:])
        if near is None:
            stop = chance.randrange(len(city.names))
            near = city.lats[stop], city.lons[stop]
        return tuple(value + chance.gauss(0, 0.003) for value in near)

    for _ in range(count):
        start = place()
        end = place(start if chance.random() < 0.05 else None)
        kind = chance.random()
        if kind < 0.1 and holidays:
            day = chance.choice(holidays)
        elif kind < 0.15:
            day = city.last + chance.randrange(1, 400)
        else:
            day = chance.randrange(first, last + 1)
        hour = chance.choice([chance.uniform(0, 24), chance.uniform(6, 20)])
        fields = [f"{value:.6f}" for value in (*start, *end)]
        fields += [str(EPOCH + datetime.timedelta(day)), str(int(hour * 60) * 60)]
        fields += [chance.choice(["leave", "arrive"]), chance.choice(["sunday", "weekday"])]
        yield "\t".join(fields)


def check_steps(city, search, option):
    """Follows one option of the Rust core as a person would, with the source data."""
    head, *steps = option.split("|")
    departure, arrival = map(int, head.split())
    now, here, buses, walked = departure, None, 0, None
    near = city.near(search["from"]), city.near(search["to"])
    for position, step in enumerate(steps):
        kind, *values = step.split(" ")
        if kind == "w":
            if walked is not None:
                return "two walks in sequence"
            walked = int(values[0])
            continue
        date, board, leave, starts, ends = values[:5]
        line_trip = city.trips[" ".join(values[5:])]
        day = (datetime.date.fromisoformat(date) - EPOCH).days
        base = (day - search["day"]) * DAY
        _, _, _, calls, times, days = line_trip
        board, leave, starts, ends = int(board), int(leave), int(starts), int(ends)
        if city.used_day(day, search["holiday"]) not in days:
            return "the bus does not run on this day"
        if not board < leave or not calls[board][1] or not calls[leave][2]:
            return "boarding or leaving is not possible"
        if (times[board][1] + base, times[leave][0] + base) != (starts, ends):
            return "wrong time"
        stop = city.index[calls[board][0]]
        if here is None:
            distance = near[0].get(stop)
            ready = now + walk_seconds(walked or 0)
            is_right = distance == (walked or 0) and ready == starts
        else:
            distance = int(
                meters(city.lats[here], city.lons[here], city.lats[stop], city.lons[stop])
            )
            ready = now + 120 + walk_seconds(walked or 0)
            is_right = distance == (walked or 0) <= 400 and ready <= starts
        if not is_right:
            return f"step {position} is not possible"
        now, here, walked = ends, city.index[calls[leave][0]], None
        buses += 1
    if near[1].get(here) != (walked or 0) or now + walk_seconds(walked or 0) != arrival:
        return "wrong arrival"
    return (departure, arrival, buses - 1)


def compare(city, searches, answers, threads):
    local = threading.local()

    def answer(search):
        if not hasattr(local, "oracle"):
            local.oracle = Oracle(city)
        return local.oracle.answer(search)

    questions = list(read_searches(searches))
    with ThreadPoolExecutor(threads) as pool:
        right = list(pool.map(answer, questions))
    wrong, options, kinds, transfers = 0, 0, {}, [0] * RIDES
    lines = answers.read_text("utf-8").splitlines()
    for number, (search, line, expected) in enumerate(
        zip(questions, lines, right, strict=True), 1
    ):
        _, kind, *found = line.split("\t")
        kind = kind.split("(")[0]
        followed = [check_steps(city, search, option) for option in found]
        problems = [step for step in followed if isinstance(step, str)]
        if problems or (kind, sorted(followed)) != expected:
            wrong += 1
            print(f"search {number}: {problems or ''} {kind} {followed} instead of {expected}")
        kinds[kind] = kinds.get(kind, 0) + 1
        options += len(found)
        for option in expected[1]:
            transfers[option[2]] += 1
    print(f"{len(lines)} searches, {options} options, {wrong} different")
    print("answers:", ", ".join(f"{name} {count}" for name, count in sorted(kinds.items())))
    print("options by transfers:", ", ".join(map(str, transfers)))
    return wrong


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("searches", "compare"):
        command = commands.add_parser(name)
        command.add_argument("timetable", type=pathlib.Path)
        command.add_argument("package", type=pathlib.Path, help="folder of the city")
        command.add_argument("searches", type=pathlib.Path)
        if name == "compare":
            command.add_argument("answers", type=pathlib.Path)
            command.add_argument("--threads", type=int, default=4)
        else:
            command.add_argument("--count", type=int, default=1_000)
            command.add_argument("--seed", type=int, default=18)
    arguments = parser.parse_args()
    city = City(arguments.timetable, arguments.package)
    if arguments.command == "compare":
        sys.exit(compare(city, arguments.searches, arguments.answers, arguments.threads) > 0)
    searches = create_searches(city, arguments.count, arguments.seed)
    arguments.searches.write_text("\n".join(searches) + "\n")


if __name__ == "__main__":
    main()
