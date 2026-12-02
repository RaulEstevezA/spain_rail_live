"""
Builds data/timetable/ from Renfe's static GTFS timetables.

Sources (Renfe Data, CC BY 4.0):
  Long and medium distance: https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip
  Cercanías and Rodalies:   https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip
Usage: python3 tools/build_timetable.py LD_DIR CERCANIAS_DIR OUTPUT_DIR [YYYYMMDD]
       (each *_DIR is an unzipped GTFS; the date defaults to today in Madrid)

Trains are keyed by number, which the live feeds also publish, so the files stay useful
after the generation day; times and stops are those scheduled on that day (or, for a
train that does not run then, on its most frequent schedule) and may differ on others.

Output:
  index.json           {"date": "YYYYMMDD", "stations": {stopId: name}, "areas": [NN],
                        "products": [name], "longDistance": {number: productIndex}}
  long-distance.json   {number: [stopId, arrival, departure, ...]}
  cercanias-NN.json    one per Cercanías area (NN, the first two digits of its trip IDs):
                       {number + line: [stopId, arrival, departure, ...]}
Times are minutes after midnight of the service day and may exceed 1440.
"""
import csv
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo

# Cercanías trip IDs: area (2 digits), service (2 digits and a letter), number and line.
CERCANIAS_TRIP = re.compile(r'^(\d{2})(\d{2}[A-Z])(\d+)([A-Za-z]\w*)$')


def rows(path):
    with open(path, encoding='utf-8-sig', newline='') as source:
        for row in csv.DictReader(source):
            yield {key.strip(): (value or '').strip() for key, value in row.items() if key}


def minutes(text):
    hours, mins, _ = text.split(':')
    return int(hours) * 60 + int(mins)


def active_services(folder, day):
    """Service IDs running on `day` (YYYYMMDD) according to calendar and calendar_dates."""
    weekday = date(int(day[:4]), int(day[4:6]), int(day[6:])).strftime('%A').lower()
    active = set()
    calendar = os.path.join(folder, 'calendar.txt')
    if os.path.exists(calendar):
        for row in rows(calendar):
            if row['start_date'] <= day <= row['end_date'] and row.get(weekday) == '1':
                active.add(row['service_id'])
    exceptions = os.path.join(folder, 'calendar_dates.txt')
    if os.path.exists(exceptions):
        for row in rows(exceptions):
            if row['date'] == day:
                (active.add if row['exception_type'] == '1' else active.discard)(row['service_id'])
    return active


def choose_trips(candidates, active):
    """One trip per key: one running on the day, else the one whose service is most common."""
    chosen = {}
    for key, trips in candidates.items():
        running = sorted(trip for trip, service in trips if service in active)
        if running:
            chosen[key] = running[0]
        else:
            common = Counter(service for _, service in trips).most_common(1)[0][0]
            chosen[key] = min(trip for trip, service in trips if service == common)
    return chosen


def stop_sequences(folder, wanted):
    """{trip_id: [stopId, arrival, departure, ...]} for the wanted trips, in stop order."""
    stops = defaultdict(list)
    with open(os.path.join(folder, 'stop_times.txt'), encoding='utf-8-sig', newline='') as source:
        reader = csv.reader(source)
        header = [name.strip() for name in next(reader)]
        trip, arrival, departure, stop, sequence = (header.index(name) for name in
            ('trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence'))
        for row in reader:
            trip_id = row[trip].strip()
            if trip_id in wanted:
                stops[trip_id].append((int(row[sequence]), row[stop].strip(),
                                       minutes(row[arrival].strip()), minutes(row[departure].strip())))
    return {trip_id: [value for _, *entry in sorted(entries) for value in entry]
            for trip_id, entries in stops.items()}


def write(path, data):
    with open(path, 'w', encoding='utf-8') as target:
        json.dump(data, target, ensure_ascii=False, separators=(',', ':'))


def main(long_distance, cercanias, output, day=None):
    day = day or datetime.now(ZoneInfo('Europe/Madrid')).strftime('%Y%m%d')
    os.makedirs(output, exist_ok=True)

    stations = {}
    for folder in (cercanias, long_distance):  # Long-distance names win where both exist.
        for row in rows(os.path.join(folder, 'stops.txt')):
            stations[row['stop_id']] = re.sub(r'\s+', ' ', row['stop_name'])

    # Long and medium distance: the number is trip_short_name; the product is the route name.
    product_of_route = {row['route_id']: row['route_short_name'] for row in rows(os.path.join(long_distance, 'routes.txt'))}
    candidates, product_of_number = defaultdict(list), {}
    for row in rows(os.path.join(long_distance, 'trips.txt')):
        number = row['trip_short_name']
        candidates[number].append((row['trip_id'], row['service_id']))
        product_of_number[number] = product_of_route.get(row['route_id'], '')
    chosen = choose_trips(candidates, active_services(long_distance, day))
    sequences = stop_sequences(long_distance, set(chosen.values()))
    write(os.path.join(output, 'long-distance.json'),
          {number: sequences[trip] for number, trip in sorted(chosen.items()) if trip in sequences})
    products = sorted({name for name in product_of_number.values() if name})
    longdistance_products = {number: products.index(name) for number, name in sorted(product_of_number.items()) if name}

    # Cercanías: one file per area, keyed by number and line as in the live labels.
    candidates, area_of_key = defaultdict(list), {}
    for row in rows(os.path.join(cercanias, 'trips.txt')):
        match = CERCANIAS_TRIP.match(row['trip_id'])
        if not match:
            continue
        key = (match[1], match[3] + match[4])
        candidates[key].append((row['trip_id'], row['service_id']))
    chosen = choose_trips(candidates, active_services(cercanias, day))
    sequences = stop_sequences(cercanias, set(chosen.values()))
    areas = defaultdict(dict)
    for (area, key), trip in sorted(chosen.items()):
        if trip in sequences:
            areas[area][key] = sequences[trip]
    for area, trains in areas.items():
        write(os.path.join(output, f'cercanias-{area}.json'), trains)

    write(os.path.join(output, 'index.json'), {
        'date': day, 'stations': dict(sorted(stations.items())), 'areas': sorted(areas),
        'products': products, 'longDistance': longdistance_products,
    })


if __name__ == '__main__':
    main(*sys.argv[1:5])
