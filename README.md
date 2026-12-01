# Spain Rail Live

Spain Rail Live is an independent demo that shows, on an interactive map, the train positions that Renfe publishes for its high-speed, long-distance and medium-distance services. It is not an official Renfe or Adif service, it does not cover every Spanish rail operator, and it must not be used to plan journeys.

## Goals

- Show the published vehicle positions clearly, without inventing data the feed does not contain.
- Stay free to run: static hosting on GitHub Pages, a free Cloudflare Worker and no paid map services.
- Keep the code small, modular and dependency-light: HTML, CSS and native ES modules, no build step.

## Features

- One marker per physical train, with status colour **and** symbol (`→` in transit, `■` stopped, `↓` approaching, `?` unknown) and a visible legend.
- Grouping of crowded markers below zoom level 10; selecting a group zooms into it.
- Popup per train: train ID, trip IDs, status, coordinates, reference stop ID, operator and the Renfe timestamp. Missing fields read "Sin información".
- Automatic refresh every 15 seconds, manual refresh, no overlapping requests, progressive retry delays and `Retry-After` support.
- Polling pauses while the tab is hidden or the browser is offline, and resumes only when an update is due.
- Smooth visual transitions between received positions (never extrapolated), disabled with `prefers-reduced-motion`.
- Statistics panel, connection indicator, last receipt time, Renfe time, measured offset and next update.
- Local search by train or trip ID (Enter locates a single match), status filter, visible counter and map centring.
- Light and dark themes that follow the system until the visitor chooses one, stored in `localStorage`.
- Responsive layout for desktop, tablet and mobile; keyboard navigation, focus indicators and accessible status messages.

## Technology

- HTML5, CSS3 and native JavaScript with ES modules
- [Leaflet 1.9.4](https://leafletjs.com/) from jsDelivr, pinned with Subresource Integrity hashes
- [OpenStreetMap](https://www.openstreetmap.org/) raster tiles
- A Cloudflare Worker as a CORS proxy for the Renfe feed
- GitHub Pages, with no build step, package manager or server-side runtime

## Architecture

```text
Browser (GitHub Pages)                Cloudflare Worker                 Renfe
map.html ── app.js ── polling.js ──▶  spain-rail-live-api  ──(15 s)──▶  gtfsrt.renfe.com
              │          └ api.js     origin check + cache               vehicle_positions_LD.json
              └ map.js (Leaflet)
```

| Module | Responsibility |
| --- | --- |
| `config.js` | Endpoint, timings, map options, status labels and symbols |
| `api.js` | Fetch with timeout and cancellation, HTTP and JSON validation, normalization and de-duplication |
| `polling.js` | Request scheduling, retries, visibility and network events, connection state |
| `map.js` | Leaflet map, marker reconciliation, grouping, transitions and popups |
| `app.js` | Statistics, filters, search, freshness messages and controls |
| `theme.js` | Light and dark theme (classic script so it applies before the first paint) |

Markers are kept in a `Map` keyed by vehicle and updated in place; groups are reused between refreshes, so a refresh does not rebuild the map or its DOM. All feed values are written with `textContent`, never `innerHTML`.

## Project structure

```text
.
├── assets/icons/
├── css/styles.css
├── js/
│   ├── api.js
│   ├── app.js
│   ├── config.js
│   ├── map.js
│   ├── polling.js
│   └── theme.js
├── index.html
├── map.html
├── LICENSE
└── README.md
```

## Data source

The app reads Renfe's [vehicle positions feed for high-speed, long-distance and medium-distance services](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md) in [GTFS-Realtime JSON](https://gtfsrt.renfe.com/vehicle_positions_LD.json). Each entity provides a vehicle ID, trip ID, coordinates, a `currentStatus` and, sometimes, a stop ID. Station names, destinations, speeds, delays and arrival estimates are not available, and the app does not invent them.

The feed often lists the same vehicle several times with different trip variants (for example `0518312026-11-30`, `0518322026-11-30` and `0518332026-11-30`) at identical coordinates. The app merges them into one train and lists every trip ID in its popup. Entries without an identifier or with invalid coordinates, including `(0, 0)`, are discarded and counted.

## Cloudflare Worker and CORS

Browsers block a page on `github.io` from reading a response from `gtfsrt.renfe.com` unless that server sends CORS headers, which it does not. The Worker at `https://spain-rail-live-api.tevezabella.workers.dev` solves this:

1. It accepts only `GET` and `OPTIONS` on `/`, and rejects browser origins that are not in its allow list.
2. It fetches the Renfe feed with a 10-second timeout and validates its basic GTFS structure.
3. It returns the original JSON unchanged with `Access-Control-Allow-Origin` set to the caller's allowed origin.
4. It stores valid responses in Cloudflare's cache for 15 seconds under a fixed key, so every visitor shares one upstream request per interval.

The cache must stay in place before any publication with significant traffic: without it every visitor would trigger its own Renfe request every 15 seconds and could exhaust the free Worker plan.

## Run locally

ES modules must be served over HTTP. From the repository root run `python3 -m http.server 8000` (or use VS Code Live Server) and open `http://localhost:8000`.

The Worker only answers origins in its allow list. To see live trains locally, add the local origin (for example `http://localhost:8000` or `http://127.0.0.1:5500`) to `ALLOWED_ORIGINS` in the Worker, and remove it again before a public release. Without it the map loads but the API reports a connection error.

No Node.js, npm, dependencies, environment variables or build command are required.

## Publish on GitHub Pages

1. In the repository settings open **Pages** and choose **Deploy from a branch**.
2. Select the branch and the **/ (root)** folder.
3. Make sure the Pages origin (`https://<user>.github.io`) is in the Worker's `ALLOWED_ORIGINS`.
4. Open the published URL and check that **Abrir mapa**, **Volver al menú** and the live data work under the project subpath. All paths are relative.

## Timestamp offset

The Renfe header timestamp advances every 15 seconds but has been consistently about 3,600 seconds behind the receipt time. The cause is not confirmed: it may be a time zone error (Spain is UTC+1 in winter) or a real publication delay. If the offset becomes about 7,200 seconds in summer time, a time zone error becomes the likely explanation.

The app therefore keeps the original timestamp without correction, shows both the receipt time and the Renfe time, and displays the measured offset. Freshness is judged by whether the Renfe timestamp keeps advancing and whether new responses keep arriving, never by comparing it with the clock. Positions are not guaranteed to match the current moment.

## Known limitations

- Only the services in Renfe's high-speed, long-distance and medium-distance feed are shown; Cercanías and other operators are not.
- Stop IDs are shown as published, without station names.
- Marker transitions span most of the update interval, so a marker reaches the latest received position shortly before the next update.
- The OpenStreetMap base map keeps its light style in dark mode.
- The timestamp offset described above remains unexplained.

## Data use and attribution

- Train data: [Renfe Data](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data is normalized for display.
- Base map: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), used under the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- Map library: [Leaflet](https://github.com/Leaflet/Leaflet/blob/v1.9.4/LICENSE), BSD-2-Clause license.

Spain Rail Live has no affiliation with Renfe or Adif. Use official sources to plan journeys.

## Possible improvements

- Confirm the timestamp offset with the publisher.
- Show station names by matching stop IDs to an authoritative station dataset.
- Add a dark base map from a free provider that allows it.
- Include other Renfe feeds, such as Cercanías, if they become available in the same format.

## License

This project is available under the [MIT License](./LICENSE).
