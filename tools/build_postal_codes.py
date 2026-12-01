"""
Builds data/postal-codes.json from the GeoNames postal code dump for Spain.

Source: https://download.geonames.org/export/zip/ES.zip (CC BY 4.0, credit GeoNames).
Usage:  python3 tools/build_postal_codes.py path/to/ES.txt > data/postal-codes.json

Output: {"08001": [lat, lon, "Place"], "25001": [lat, lon, "Place", south, west, north, east]}
The centre is the middle of the places listed for the code; the bounding box is only
included when a code covers places at different coordinates.
"""
import csv
import json
import re
import sys
from collections import defaultdict

POSTAL_CODE = re.compile(r'^(0[1-9]|[1-4]\d|5[0-2])\d{3}$')
PRECISION = 3  # About 100 m, enough to centre the map.


def main(path):
    places = defaultdict(list)
    with open(path, encoding='utf-8', newline='') as source:
        for row in csv.reader(source, delimiter='\t'):
            if len(row) < 11 or row[0] != 'ES' or not POSTAL_CODE.match(row[1]):
                continue
            try:
                latitude, longitude = float(row[9]), float(row[10])
            except ValueError:
                continue
            places[row[1]].append((latitude, longitude, row[2].strip()))

    output = {}
    for code in sorted(places):
        entries = places[code]
        south = min(p[0] for p in entries)
        north = max(p[0] for p in entries)
        west = min(p[1] for p in entries)
        east = max(p[1] for p in entries)
        names = list(dict.fromkeys(p[2] for p in entries if p[2]))
        name = names[0] if len(names) == 1 else f'{names[0]} y {len(names) - 1} más'
        record = [round((south + north) / 2, PRECISION), round((west + east) / 2, PRECISION), name]
        if (south, west) != (north, east):
            record += [round(value, PRECISION) for value in (south, west, north, east)]
        output[code] = record

    json.dump(output, sys.stdout, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
