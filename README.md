# Spain Rail Live

Spain Rail Live is a small web application for visualising railway traffic across Spain on an interactive map. This first phase provides the responsive interface and map foundation; live train data is not loaded yet.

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

Then open [http://localhost:8000](http://localhost:8000) and select **Open map**.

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
│   └── map.js
├── index.html
├── LICENSE
├── map.html
└── README.md
```

`config.js` contains the map settings, OpenStreetMap tile configuration and API endpoint. `map.js` owns map creation, while `app.js` is the application entry point. `api.js` is intentionally inactive until the live-data phase.

## Current scope

The map is centred on Spain and supports panning and zooming. This phase deliberately excludes API requests, train markers, automatic updates, movement animations, filters and statistics.

## License

This project is available under the [MIT License](./LICENSE).
