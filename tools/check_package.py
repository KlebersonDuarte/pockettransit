"""Compares random trips of a package with the original timetable, without the Rust code."""

import argparse
import csv
import datetime
import io
import itertools
import json
import math
import pathlib
import random
import re
import struct
import sys
import unicodedata
import zipfile
import zlib

EPOCH = datetime.date(1970, 1, 1)
TOP_SPEED = 80 / 3.6
ROUNDING_SECONDS = 60
SHORT_FORMS = {
    "pca": "praca",
    "av": "avenida",
    "rod": "rodovia",
}
# At the end of a name, these are not short forms: "Santa Teresa - TV".
SHORT_BEFORE_A_NAME = {"tv": "travessa", "al": "alameda"}


class Reader:
    def __init__(self, data):
        self.data = data
        self.at = 0

    def byte(self):
        self.at += 1
        return self.data[self.at - 1]

    def unsigned(self):
        value = shift = 0
        while True:
            byte = self.byte()
            value |= (byte & 127) << shift
            shift += 7
            if byte < 128:
                return value

    def signed(self):
        value = self.unsigned()
        return value >> 1 ^ -(value & 1)

    def raw(self, length):
        self.at += length
        return self.data[self.at - length : self.at]

    def text(self):
        return self.raw(self.unsigned()).decode()

    def list(self, read):
        return [read() for _ in range(self.unsigned())]

    def texts(self):
        previous = b""

        def read():
            nonlocal previous
            shared, length = self.unsigned(), self.unsigned()
            previous = previous[:shared] + self.raw(length)
            return previous.decode()

        return self.list(read)

    def running(self, read):
        total = 0

        def step():
            nonlocal total
            total += read()
            return total

        return self.list(step)


def read_sections(path):
    data = path.read_bytes()
    mark, version, count, length, checksum = struct.unpack("<4sHHII", data[:16])
    assert mark == b"PTKT" and version == 1
    assert len(data) == 16 + length and zlib.crc32(data[16:]) == checksum
    sections, at = {}, 16
    for _ in range(count):
        number, raw, packed = struct.unpack("<HII", data[at : at + 10])
        sections[number] = Reader(zlib.decompress(data[at + 10 : at + 10 + packed]))
        assert len(sections[number].data) == raw
        at += 10 + packed
    return sections


def read_package(path):
    sections = read_sections(path)
    info = sections[1]
    for _ in range(4):
        info.text()
    first, last = info.signed(), info.signed()

    lines = sections[3]
    line_ids = lines.texts()
    stops = sections[4]
    stop_ids = stops.texts()

    services = sections[5]

    def service():
        weekdays, start, end = services.byte(), services.signed(), services.signed()
        exceptions = services.list(lambda: (services.signed(), services.byte()))
        days = {d for d in range(start, end + 1) if weekdays >> (d + 3) % 7 & 1}
        for day, runs in exceptions:
            days.add(day) if runs else days.discard(day)
        return days

    days = services.list(service)

    profiles = sections[6]

    def profile():
        now = 0

        def stop_time():
            nonlocal now
            packed = profiles.unsigned()
            arrival = now + (packed >> 2)
            now = arrival if packed & 1 else arrival + profiles.unsigned()
            return arrival, now, bool(packed & 2)

        return profiles.list(stop_time)

    times = profiles.list(profile)

    patterns = sections[7]
    trips = {}

    def pattern():
        line, direction = line_ids[patterns.unsigned()], patterns.byte()
        headsign = patterns.text()
        patterns.unsigned()
        calls = patterns.list(patterns.unsigned)
        calls = [(stop_ids[c >> 2], bool(c & 1), bool(c & 2)) for c in calls]
        departures = patterns.running(patterns.unsigned)
        chosen = patterns.running(patterns.signed)
        running = patterns.list(patterns.unsigned)
        for start, number, service, name in zip(
            departures, chosen, running, patterns.texts(), strict=True
        ):
            assert name not in trips
            shifted = [(a + start, d + start, e) for a, d, e in times[number]]
            trips[name] = (line, direction, headsign, calls, shifted, days[service])

    patterns.list(pattern)
    return first, last, trips


def seconds(text):
    if not text.strip():
        return None
    hours, minutes, rest = text.split(":")
    return int(hours) * 3600 + int(minutes) * 60 + int(rest)


def day_number(text):
    day = datetime.datetime.strptime(text, "%Y%m%d").date()
    return (day - EPOCH).days


def table(archive, name):
    return csv.DictReader(io.TextIOWrapper(archive.open(name), "utf-8-sig"))


def source_days(archive):
    names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    services = {}
    for row in table(archive, "calendar.txt"):
        start, end = day_number(row["start_date"]), day_number(row["end_date"])
        services[row["service_id"]] = {
            d
            for d in range(start, end + 1)
            if row[names[(EPOCH + datetime.timedelta(d)).weekday()]] == "1"
        }
    for row in table(archive, "calendar_dates.txt"):
        days = services.setdefault(row["service_id"], set())
        change = days.add if row["exception_type"] == "1" else days.discard
        change(day_number(row["date"]))
    return services


def source_calls(archive, wanted):
    calls = {}
    stream = io.TextIOWrapper(archive.open("stop_times.txt"), "utf-8-sig", newline="")
    header = next(csv.reader([stream.readline()]))
    trip = header.index("trip_id")
    assert trip == 0
    for line in stream:
        name = line.split(",", 1)[0]
        if name in wanted:
            row = dict(zip(header, next(csv.reader([line])), strict=True))
            calls.setdefault(name, []).append(row)
    for rows in calls.values():
        rows.sort(key=lambda row: int(row["stop_sequence"]))
    return calls


def spelled(name):
    """A name without accents, capital letters, spaces, punctuation and short forms."""
    letters = unicodedata.normalize("NFD", name.lower().replace("_", " "))
    letters = "".join(letter for letter in letters if not unicodedata.combining(letter))
    letters = re.sub(
        r"(^|[-/]\s*)(tv|al)\b(?=[. ]+[a-z0-9])|\b(tv|al)(?=\.\s*[a-z0-9])",
        lambda found: (found[1] or "") + SHORT_BEFORE_A_NAME[found[2] or found[3]],
        letters,
    )
    return "".join(SHORT_FORMS.get(word, word) for word in re.findall(r"[a-z0-9]+", letters))


def straight_meters(stops, places):
    total = 0
    for (lat, lon), (next_lat, next_lon) in itertools.pairwise(places[stop[0]] for stop in stops):
        east = (next_lon - lon) * math.cos(math.radians(lat))
        total += 111_195 * math.hypot(next_lat - lat, east)
    return total


def estimate_problems(calls, kept, stops, times, places):
    """Problems of a trip that has only the first time of the source."""
    problems = []
    seconds_in_source = seconds(calls[-1]["arrival_time"]) - seconds(calls[0]["departure_time"])
    meters, duration = straight_meters(stops, places), times[-1][0] - times[0][0]
    # The path is longer than the straight lines between the stops.
    if 2 * meters <= TOP_SPEED * seconds_in_source:
        problems.append("replaced a possible duration")
    departure = seconds(kept[0]["departure_time"])
    is_approximate = kept[0].get("timepoint") == "0"
    if departure is not None and times[0] != (departure, departure, is_approximate):
        problems.append("departure")
    if not all(estimated for _, _, estimated in times[1:]):
        problems.append("estimate without a mark")
    if not 5 <= 3.6 * meters / max(duration, 1) <= 40:
        problems.append(f"{meters:.0f} m in {duration} s")
    if any(after[0] < before[1] for before, after in itertools.pairwise(times)):
        problems.append("time goes back")
    return problems


def is_too_fast(call, other, stops, places):
    """Whether the source needs an impossible speed between two calls, in straight lines."""
    start, end = seconds(call["departure_time"]), seconds(other["arrival_time"])
    if start is None or end is None:
        return False
    # The path is longer than the straight lines between the stops.
    return 2 * straight_meters(stops, places) > TOP_SPEED * (end - start + ROUNDING_SECONDS)


def could_replace(position, kept, stops, places):
    """Whether the time of a stop makes no sense next to another time of the same trip."""
    before = (
        is_too_fast(kept[other], kept[position], stops[other : position + 1], places)
        for other in range(position)
    )
    after = (
        is_too_fast(kept[position], kept[other], stops[position : other + 1], places)
        for other in range(position + 1, len(kept))
    )
    return any(before) or any(after)


def fast_pieces(stops, times, places):
    """Pieces between two times of the source that no bus can do."""
    known = [index for index, (_, _, estimated) in enumerate(times) if not estimated]
    return sum(
        straight_meters(stops[one : other + 1], places)
        > TOP_SPEED * (times[other][0] - times[one][1] + ROUNDING_SECONDS)
        for one, other in itertools.pairwise(known)
    )


def compare(row, calls, days, package, misplaced, places):
    line, direction, headsign, stops, times, runs = package
    problems = []
    if (row["route_id"], int(row["direction_id"] or 0)) != (line, direction):
        problems.append("line or direction")
    if spelled(row["trip_headsign"]) != spelled(headsign):
        problems.append("headsign")
    if days != runs:
        problems.append("days")
    removed = misplaced - {stop[0] for stop in stops}
    kept = [call for call in calls if call["stop_id"] not in removed]
    if [c["stop_id"] for c in kept] != [s[0] for s in stops]:
        return problems + ["stops"]
    arrival = seconds(kept[-1]["arrival_time"])
    if arrival is not None and arrival != times[-1][0]:
        return problems + estimate_problems(calls, kept, stops, times, places)
    if len(kept) == len(calls):
        duration = seconds(kept[-1]["arrival_time"]) - seconds(kept[0]["departure_time"])
        if straight_meters(stops, places) > TOP_SPEED * duration:
            problems.append("impossible duration")
    if fast_pieces(stops, times, places):
        problems.append("impossible piece")
    now = 0
    for position, (call, stop, (arrival, departure, estimated)) in enumerate(
        zip(kept, stops, times, strict=True)
    ):
        first, last = position == 0, position == len(kept) - 1
        source_arrival = seconds(call["departure_time" if first else "arrival_time"])
        source_departure = seconds(call["arrival_time" if last else "departure_time"])
        if source_arrival is None:
            if not estimated:
                problems.append("missing time without a mark")
        elif (arrival, departure) != (source_arrival, source_departure):
            is_middle = not first and not last
            if not (estimated and is_middle and could_replace(position, kept, stops, places)):
                problems.append(f"time of stop {position}")
        elif estimated != (call.get("timepoint") == "0"):
            problems.append("approximate mark")
        if not now <= arrival <= departure:
            problems.append("time goes back")
        now = departure
        allowed = call.get("pickup_type") != "1", call.get("drop_off_type") != "1"
        if stop[1:] != allowed:
            problems.append("boarding or leaving")
    return problems


def timetable_of(city):
    manifest = json.loads((city / "manifest").read_text("utf-8"))
    return city / json.loads(manifest["payload"])["version"] / "timetable.ptk"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("timetable", type=pathlib.Path)
    parser.add_argument("package", type=pathlib.Path, help="folder of the city")
    parser.add_argument("--trips", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=18)
    arguments = parser.parse_args()

    first, last, package = read_package(timetable_of(arguments.package))
    report = (arguments.package / "report.txt").read_text("utf-8")
    ignored = int(re.search(r"Trips ignored: (\d+)", report)[1])
    misplaced = set(re.findall(r"^    (\S+) .*, in ", report, re.M))
    archive = zipfile.ZipFile(arguments.timetable)
    trips = {row["trip_id"]: row for row in table(archive, "trips.txt")}
    assert package.keys() <= trips.keys()
    assert len(package) + ignored == len(trips)

    missing = sorted(trips.keys() - package.keys())
    chosen = random.Random(arguments.seed).sample(sorted(package), min(arguments.trips, len(package)))
    calls = source_calls(archive, {*chosen, *missing})
    services = source_days(archive)
    places = {
        row["stop_id"]: (float(row["stop_lat"]), float(row["stop_lon"]))
        for row in table(archive, "stops.txt")
    }

    wrong = 0
    for name in chosen:
        row = trips[name]
        days = services[row["service_id"]]
        problems = compare(row, calls[name], days, package[name], misplaced, places)
        if problems:
            wrong += 1
            print(name, ", ".join(sorted(set(problems))))
    for name in missing:
        rows = calls.get(name, [])
        usable = len(rows) >= 2 and rows[0]["departure_time"] and rows[-1]["arrival_time"]
        if usable and services.get(trips[name]["service_id"]):
            wrong += 1
            print(name, "was ignored without a reason")
    period = " to ".join(str(EPOCH + datetime.timedelta(day)) for day in (first, last))
    print(f"{len(chosen)} trips compared, {len(missing)} ignored trips confirmed, {wrong} wrong, {period}")
    sys.exit(wrong > 0)


if __name__ == "__main__":
    main()
