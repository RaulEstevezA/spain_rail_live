# Spain Rail Live

Spain Rail Live is an independent portfolio demo for exploring vehicle positions published by Renfe for its high-speed, long-distance and medium-distance services. Use official sources to plan journeys.

The Spanish interface shows clustered train markers, individual journey details, connection and freshness indicators, and status totals. Search by train or trip ID, filter by status and locate a matching journey. The dashboard refreshes every 15 seconds while visible, with manual refresh and progressively delayed retries. The theme follows the system until a visitor chooses a preference.

## Technology

- HTML5, CSS3 and native JavaScript with ES modules
- [Leaflet 1.9.4](https://leafletjs.com/) loaded from a CDN
- [OpenStreetMap](https://www.openstreetmap.org/) map tiles
- A Cloudflare Worker prepared as the Renfe API proxy
- GitHub Pages compatible, with no build step or server-side runtime

## Run locally

ES modules must be served over HTTP rather than opened directly from the file system. From the repository root, run either of these zero-configuration local servers:

```bash
python3 -m http.server 8000
```

or:

```bash
php -S localhost:8000
```

Then open [http://localhost:8000](http://localhost:8000) and select **Abrir mapa**.

The Worker currently rejects the `http://localhost:8000` origin with HTTP 403. This URL can be used to inspect the interface and map tiles. Live train requests work from the allowed GitHub Pages origin.

The project does not require Node.js, npm, dependencies, environment variables or a build command.

## Project structure

```text
.
├── assets/
│   └── icons/
├── css/
│   └── styles.css
├── js/
│   ├── api.js
│   ├── app.js
│   ├── config.js
│   ├── map.js
│   ├── polling.js
│   └── theme.js
├── index.html
├── LICENSE
├── map.html
└── README.md
```

`api.js` validates and normalizes snapshots. `polling.js` manages request scheduling and cancellation. `map.js` initializes Leaflet and reconciles markers by journey ID. `app.js` coordinates filters, statistics and map controls. `config.js` stores the map, endpoint and timing settings. `theme.js` manages the theme across both pages.

## Data sources and limitations

The [Renfe Data vehicle-position feed](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app normalizes its [GTFS-Realtime JSON](https://gtfsrt.renfe.com/vehicle_positions_LD.json) for display. It covers the services represented in that feed. Station names, destinations, speeds, delays and arrival estimates are unavailable. Spain Rail Live is unaffiliated with Renfe and Adif.

The existing Cloudflare Worker proxies the feed with CORS response headers so browsers can read it from the GitHub Pages origin. Configure a shared cache in the Worker before publishing to a sizable audience to limit upstream requests.

The dashboard distinguishes browser receipt time from the original Renfe timestamp and formats both in Madrid time. An approximately 3,600-second discrepancy has been observed. Its cause is unconfirmed and the app applies zero offset correction. Displayed positions may be stale. Marker animation only interpolates visually between received points.

The base map uses [OpenStreetMap](https://www.openstreetmap.org/copyright) under its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). [Leaflet](https://github.com/Leaflet/Leaflet/blob/v1.9.4/LICENSE) uses the BSD-2-Clause license.

## GitHub Pages

In the repository settings, open **Pages**, select **Deploy from a branch**, and choose the branch containing these files and the **/ (root)** folder. Open the published URL after deployment and verify that **Abrir mapa** and **Volver al menú** work under the project subdirectory.

Future work could verify the timestamp discrepancy with the publisher or add station names if an authoritative station dataset can be matched to the published IDs.

## License

This project is available under the [MIT License](./LICENSE).
