# Spain Rail Live · Documentation

Spain Rail Live is an independent demo that shows, on an interactive map, the train positions published as open data by Renfe (high-speed, long-distance and medium-distance services, plus Cercanías and Rodalies) and by Ferrocarrils de la Generalitat de Catalunya (FGC). It is not an official Renfe, Adif or FGC service, it does not cover every Spanish rail operator, and it must not be used to plan journeys.

Only sources that publish real positions are included. Operators that publish timetables but no positions, such as Iryo, Ouigo or Metrovalencia, are deliberately left out instead of estimating where their trains might be.

## Goals

- Show the published vehicle positions clearly, without inventing data the feed does not contain.
- Stay free to run: static hosting on GitHub Pages, a free Cloudflare Worker and no paid map services.
- Keep the code small, modular and dependency-light: HTML, CSS and native ES modules, no build step.

## Features

- Operator selection in the menu and in the map panel. Unselected operators are never requested, which also saves API calls. The choice is stored in `localStorage`.
- One marker per physical train, with status colour **and** symbol (`→` in transit, `■` stopped, `↓` approaching, `?` unknown) and a visible legend.
- Grouping of crowded markers below zoom level 10; selecting a group zooms into it.
- Tapping a train opens a short popup with its number, delay, route and next stop. The full details (operator, status, coordinates and every field its source publishes, see [Data sources](#data-sources)) appear in the side panel; on phones, the "See all details" button scrolls to it. Missing fields are shown as unavailable.
- Search by train ID, trip ID, line, service (for example AVE or Intercity) or Cercanías area, and filter by status, service or line, and delay.
- Renfe markers carry a badge with the delay published by Renfe from 3 minutes (yellow) and from 15 minutes (red). The popup and the side panel show the delay, how early the train runs, or whether its trip is cancelled.
- For Renfe trains, the popup shows the route and the next stop with its scheduled and estimated time; the side panel adds the service, station names and the list of scheduled stops.
- A train whose published position has not changed for 5 minutes or more while not stopped at a station is dimmed with a dashed border, because its position may be out of date.
- Jump to a Spanish postal code: the map centres on its approximate location without hiding trains or changing filters. The lookup uses a local file and queries no external service.
- Only markers near the visible area are kept in the page, so hundreds of trains stay smooth to pan and zoom.
- Independent polling per source (Renfe long distance every 15 seconds, Cercanías every 20 seconds, FGC every 60 seconds), manual refresh, no overlapping requests, progressive retry delays and `Retry-After` support.
- Polling pauses while the tab is hidden or the browser is offline, and resumes only when an update is due.
- Smooth visual transitions between received positions (never extrapolated), disabled with `prefers-reduced-motion`.
- A link at the end of the side panel lets visitors report errors or send suggestions to contact.raulesteveza@gmail.com. Their email opens with technical details already included (page, browser, filters, the state of each source and the selected train), which they can delete before sending. The page itself sends nothing.
- Statistics panel, combined connection indicator and one status panel per operator with last receipt time, source time, measured offset and next update.
- Local search by train or trip ID (Enter locates a single match), status filter, visible counter and map centring.
- English and Spanish share the portfolio’s `localStorage["lang"]` preference. The menu uses a dark theme. The map follows the system theme until the visitor chooses one.
- Responsive layout for desktop, tablet and mobile; keyboard navigation, focus indicators and accessible status messages.

## Technology

- HTML5, CSS3 and native JavaScript with ES modules
- [Leaflet 1.9.4](https://leafletjs.com/) from jsDelivr, pinned with Subresource Integrity hashes
- [OpenStreetMap](https://www.openstreetmap.org/) raster tiles
- A Cloudflare Worker as a CORS proxy for the Renfe feed
- GitHub Pages, with no build step, package manager or server-side runtime

## Architecture

```text
Browser (GitHub Pages)                            Cloudflare Worker                     Renfe
map.html ── app.js ── polling.js (Renfe LD)  ──▶  /                    ──(cache 15 s)──▶  vehicle_positions_LD.json
              │                              ──▶  /retrasos            ──(cache 15 s)──▶  trip_updates_LD.json
              │       polling.js (Cercanías) ──▶  /cercanias           ──(cache 20 s)──▶  vehicle_positions.json
              │                              ──▶  /cercanias/retrasos  ──(cache 20 s)──▶  trip_updates.json
              │       polling.js (FGC) ──┐        origin check
              │          └ api.js        └──────────────────────────────────────▶  dadesobertes.fgc.cat
              └ map.js (Leaflet)                                                    (CORS enabled)
```

| Module | Responsibility |
| --- | --- |
| `config.js` | Source catalogue (URL, interval, operator), timings, map options, status labels and symbols |
| `api.js` | Fetch with timeout and cancellation, HTTP and JSON validation, one normalizer per source, de-duplication |
| `polling.js` | One poller per source: scheduling, retries, visibility and network events, connection state, `stop()` |
| `sources.js` | Stored operator selection and the shared checkbox list |
| `menu.js` | Language and operator selection on the menu page |
| `map-language.js` | Map interface translations and inherited language |
| `postal.js` | Postal code validation and lookup in `data/postal-codes.json`, loaded on first use |
| `timetable.js` | Renfe scheduled timetables and station names from `data/timetable/`, loaded on demand |
| `map.js` | Leaflet map, marker reconciliation, grouping, transitions, popups and the train panel |
| `app.js` | Statistics, filters, search, freshness messages and controls |
| `theme.js` | Light and dark theme (classic script so it applies before the first paint) |

Every normalizer produces the same train shape, so the map, filters and statistics do not depend on the source. Adding a source means one entry in `SOURCES` and one normalizer. Markers are kept in a `Map` keyed by source and vehicle and updated in place; groups are reused between refreshes, so a refresh does not rebuild the map or its DOM. All feed values are written with `textContent`, never `innerHTML`.

## Project structure

```text
.
├── assets/icons/
├── css/styles.css
├── data/
│   ├── postal-codes.json
│   └── timetable/
├── js/
│   ├── api.js
│   ├── app.js
│   ├── config.js
│   ├── map.js
│   ├── map-language.js
│   ├── menu.js
│   ├── polling.js
│   ├── postal.js
│   ├── sources.js
│   ├── theme.js
│   └── timetable.js
├── index.html
├── map.html
├── tools/
│   ├── build_postal_codes.py
│   └── build_timetable.py
├── LICENSE
├── README.md
├── README_en.md
└── README_es.md
```

## Data sources

### Renfe

The app reads Renfe's [vehicle positions feed for high-speed, long-distance and medium-distance services](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md) in [GTFS-Realtime JSON](https://gtfsrt.renfe.com/vehicle_positions_LD.json). Each entity provides a vehicle ID, trip ID, coordinates, a `currentStatus` and, sometimes, a stop ID. The feed has no station names, destinations, speeds or delays; delays and timetables come from the sources described below, and nothing is invented.

The feed often lists the same vehicle several times with different trip variants (for example `0518312026-11-30`, `0518322026-11-30` and `0518332026-11-30`) at identical coordinates. The app merges them into one train and lists every trip ID in its side panel. Entries without an identifier or with invalid coordinates, including `(0, 0)`, are discarded and counted.

### Renfe Cercanías and Rodalies

The app reads Renfe's [Cercanías vehicle positions](https://data.renfe.com/dataset/ubicacion-vehiculos) (`vehicle_positions.json`, CC BY 4.0), which uses the same GTFS-Realtime structure and is republished about every 20 seconds. It is normalized with the same code as the long-distance feed, plus:

- The line and, when present, the platform are read from the vehicle label as published, for example `C1-23574-PLATF.(6)` gives line `C1` and platform `6`.
- Each position carries its own timestamp, which the side panel shows.
- A train listed under two lines at the same position (for example C3 and C5) is merged and both lines are listed.
- Some regional trains, such as Rodalies R11 or R14–R17 services, appear in both Renfe feeds. When the same train number is published in both less than 1 km apart, the map shows it once, keeping the Cercanías entry and adding the long-distance trip to its details. With Cercanías disabled, the long-distance entry is shown again. Equal numbers further apart are both shown. On 1 December 2026, long-distance 14016 was near Alcalà de Xivert, where its timetable placed it, and a C6 vehicle 14016 (trip `4034M30716C6`) was near Castelló, 49 km away: the error was in the Cercanías feed.

### Renfe delays

Renfe publishes each trip's delay in two GTFS-Realtime trip updates feeds: [`trip_updates_LD.json`](https://gtfsrt.renfe.com/trip_updates_LD.json) for high-speed, long- and medium-distance services and [`trip_updates.json`](https://gtfsrt.renfe.com/trip_updates.json) for Cercanías and Rodalies. They are requested with the positions, through the Worker, and matched by trip ID. On 2 December 2026, 108 of 109 long-distance trains and 382 of 383 Cercanías trains had a published delay.

The trip-level delay is used, or else the first stop update's delay. Delays over 24 hours or non-numeric values are discarded; the rest are shown as published, because a delay of several hours can be real. If the delays feed fails, positions are still shown and the source panel reports delays as unavailable.

### Renfe scheduled timetables

Timetables come from Renfe's static GTFS for [high-speed, long- and medium-distance](https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip) and [Cercanías and Rodalies](https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip) services. `tools/build_timetable.py` turns them into compact JSON files in `data/timetable/`:

- `index.json` (about 50 KB): station names, the service of each long-distance train and the available Cercanías areas. Loaded with the map.
- `long-distance.json` (about 260 KB) and one `cercanias-NN.json` per area (9 KB to 730 KB): each train's stops and times. Loaded when a train is opened, only for its area.

Trains are keyed by number (and line for Cercanías), which is what the live feeds publish, so the files remain useful after the generation day. Stops and times are those scheduled on that day or, for a train that does not run then, on its most frequent calendar; they may differ on other days, and the side panel says so.

The `update-timetables.yml` workflow regenerates them every Wednesday at 03:30 UTC and can also be run by hand from the Actions tab. It commits only when a train changes, not just the generation date, and then starts the demo deployment. If the generated files are far smaller than usual, for example after an incomplete download, it fails without touching the published timetables. To regenerate them by hand, download and unzip both GTFS files and run:

```bash
python3 tools/build_timetable.py ld_folder cercanias_folder data/timetable
```

### FGC

The app reads FGC's [Geotren dataset](https://dadesobertes.fgc.cat/explore/dataset/posicionament-dels-trens/) through its open data API (`/api/explore/v2.1/catalog/datasets/posicionament-dels-trens/exports/json`). It is not GTFS-Realtime: each record provides the line, coordinates, origin and destination station codes, upcoming stops, the station where the train is parked (if any), whether it runs on time, the unit type and ID, and occupancy per car.

- Status is derived only from published data: a train with a value in `estacionat_a` is shown as stopped, any other as in transit.
- Station codes (for example `PC` or `NA`) are shown as published; the dataset does not include station names.
- The dataset carries no timestamp, so freshness is judged by whether the published positions change.
- FGC republishes the dataset every 2 minutes (measured on 1 December 2026, with an occasional longer gap). The app polls every 60 seconds, so new data appears within a minute.
- The API allows 5,000 requests per day per client. Polling every 60 seconds uses at most 1,440 per day for a visitor who keeps the map open all day.

### Postal codes

`data/postal-codes.json` holds the 11,150 Spanish postal codes from the [GeoNames postal code dump](https://download.geonames.org/export/zip/) (CC BY 4.0), with an approximate centre, a place name and, for codes covering several places, their bounding box. It is about 600 KB (about 200 KB compressed) and is downloaded only on the first search. GeoNames assigns several urban codes the same city-centre point (for example in Valencia, Málaga or Palma), so in those cities the map centres on the city rather than the district.

To regenerate it, download `ES.zip`, extract `ES.txt` and run:

```bash
python3 tools/build_postal_codes.py ES.txt > data/postal-codes.json
```

## Cloudflare Worker and CORS

Browsers block a page on `github.io` from reading a response from another domain unless that server sends CORS headers. The FGC API sends `Access-Control-Allow-Origin: *`, so the browser calls it directly. `gtfsrt.renfe.com` sends no CORS headers, so both Renfe feeds go through the Worker at `https://spain-rail-live-api.tevezabella.workers.dev`:

1. It accepts only `GET` and `OPTIONS` on four routes: `/` (long distance) and `/cercanias` for positions, and `/retrasos` and `/cercanias/retrasos` for delays. It rejects browser origins that are not in its allow list.
2. It fetches the matching Renfe feed with its own timeout (10 seconds for long distance, 20 seconds for the larger Cercanías feed) and validates its basic GTFS structure.
3. It returns the original JSON unchanged with `Access-Control-Allow-Origin` set to the caller's allowed origin.
4. It stores valid responses in Cloudflare's cache under a fixed key per route (15 seconds for long distance, 20 seconds for Cercanías), so every visitor shares one upstream request per interval.

The cache must stay in place before any publication with significant traffic: without it every visitor would trigger its own Renfe request every 15 seconds and could exhaust the free Worker plan.

## Run locally

ES modules must be served over HTTP. From the repository root run `python3 -m http.server 8000` (or use VS Code Live Server) and open `http://localhost:8000`.

The Worker only answers origins in its allow list. To see live trains locally, add the local origin (for example `http://localhost:8000` or `http://127.0.0.1:5500`) to `ALLOWED_ORIGINS` in the Worker, and remove it again before a public release. Without it the map loads but the API reports a connection error.

No Node.js, npm, dependencies, environment variables or build command are required.

## Timestamp offset

The timestamp of the long-distance feed advances every 15 seconds but is consistently about 3,600 seconds behind the receipt time. The positions themselves are current: on 1 December 2026 train 14016 was observed near Alcalà de Xivert at its scheduled time while the feed's timestamp read one hour earlier. The Cercanías feed, from the same publisher, stays within about 30 seconds of the receipt time.

The feed therefore publishes the real UTC instant minus Madrid's UTC offset, as if a UTC time had been converted to UTC a second time. The app corrects only that feed (`timestampFix: 'madrid-offset'` in `config.js`) by adding the Madrid offset in force at that instant: one hour in winter and two in summer. The corrected time is marked "(corregida)" and the published value is shown below it, so the correction stays visible.

The summer behaviour is inferred, not yet observed. If, after the change to summer time, the corrected time runs about one hour ahead of the receipt time, Renfe uses a fixed one-hour offset and the correction must become a constant 3,600 seconds.

Freshness is still judged by whether each source keeps changing and whether new responses keep arriving, never by comparing timestamps with the clock.

## Known limitations

- Only Renfe (long distance and Cercanías) and FGC are shown. Iryo, Ouigo, Metrovalencia, Euskotren and other operators publish no open positions that could be verified.
- FGC station codes are shown as published, without station names.
- Scheduled timetables are generated for one day and regenerated weekly, so a Renfe timetable change may take up to seven days to show.
- FGC data carries no timestamp, so its age cannot be shown.
- Marker transitions span most of the update interval, so a marker reaches the latest received position shortly before the next update.
- The OpenStreetMap base map keeps its light style in dark mode.
- The long-distance timestamp correction has only been verified in winter time.

## Data use and attribution

- Train data: [Renfe Data](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md) and [Dades Obertes FGC](https://dadesobertes.fgc.cat/explore/dataset/posicionament-dels-trens/), both licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data is normalized for display.
- Postal codes: [GeoNames](https://www.geonames.org/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Base map: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), used under the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- Map library: [Leaflet](https://github.com/Leaflet/Leaflet/blob/v1.9.4/LICENSE), BSD-2-Clause license.

Spain Rail Live has no affiliation with Renfe, Adif or FGC. Use official sources to plan journeys.

## Possible improvements

- Report the long-distance timestamp error to Renfe Data and remove the correction once it is fixed.
- Add a dark base map from a free provider that allows it.
- Show FGC station names by matching its codes to FGC's static GTFS stops.

## License

This project is available under the [MIT License](./LICENSE).

[Back to the main README](./README.md)
