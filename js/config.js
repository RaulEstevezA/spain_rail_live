/**
 * Central application configuration.
 * Map presentation and remote service details live here so other modules avoid literals.
 */

export const UPDATE = Object.freeze({
  timeout: 10000, maxBackoff: 120000, freshnessCheck: 5000,
  // Transitions span this share of each source's interval so markers glide instead of jumping.
  motionShare: 0.8, maxAnimatedDistance: 5000,
  // Some regional trains appear in both Renfe feeds; same number this close means same train.
  crossFeedMergeDistance: 1000,
  // A train whose published position has not changed for this long is flagged; trains
  // stopped at a station are only described, since long stops are normal there.
  stillAfter: 300000,
});

/*
 * Delay bands in seconds, as published by Renfe's trip updates. Under `minor` counts as on
 * time (Renfe measures Cercanías punctuality with a three-minute margin); from `major` on
 * the delay is shown as severe. Larger values are shown as published: a four-hour delay
 * can be real, so nothing is discarded except what cannot be a delay at all.
 */
/** Address shown at the end of the side panel for errors and suggestions. */
export const CONTACT_EMAIL = 'contact.raulesteveza@gmail.com';

export const DELAY = Object.freeze({ minor: 180, major: 900, maxPlausible: 86400 });

/*
 * Data sources. Each enabled source is polled independently; a disabled source makes no
 * requests at all. `staleAfter` is how long its data may stay unchanged before a warning.
 */
export const SOURCES = Object.freeze({
  renfe: Object.freeze({
    label: 'Renfe · Alta velocidad, larga y media distancia',
    shortLabel: 'Renfe',
    description: 'Trenes de alta velocidad, larga distancia y media distancia en toda la red.',
    publisher: 'Renfe Data',
    operator: 'Renfe',
    // Cloudflare Worker proxy: the Renfe feed sends no CORS headers.
    url: 'https://spain-rail-live-api.tevezabella.workers.dev',
    // Optional delays (GTFS-Realtime trip updates); positions are still shown without them.
    delaysUrl: 'https://spain-rail-live-api.tevezabella.workers.dev/retrasos',
    // This feed's timestamp runs behind by Madrid's UTC offset (positions themselves are
    // current), so the offset in force at that moment is added back. See README.
    timestampFix: 'madrid-offset',
    interval: 15000,
    staleAfter: 60000,
    dataUrl: 'https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md',
  }),
  cercanias: Object.freeze({
    label: 'Renfe · Cercanías y Rodalies',
    shortLabel: 'Cercanías',
    description: 'Trenes de Cercanías y Rodalies en los núcleos urbanos.',
    publisher: 'Renfe Data',
    operator: 'Renfe',
    // Same Worker, separate route: this feed sends no CORS headers either.
    url: 'https://spain-rail-live-api.tevezabella.workers.dev/cercanias',
    delaysUrl: 'https://spain-rail-live-api.tevezabella.workers.dev/cercanias/retrasos',
    // Renfe republishes this feed about every 20 seconds and the Worker caches it as long.
    interval: 20000,
    staleAfter: 80000,
    dataUrl: 'https://data.renfe.com/dataset/ubicacion-vehiculos',
  }),
  fgc: Object.freeze({
    label: 'FGC · Ferrocarrils de la Generalitat de Catalunya',
    shortLabel: 'FGC',
    description: 'Líneas urbanas, suburbanas y regionales de FGC en Cataluña.',
    publisher: 'Dades Obertes FGC',
    operator: 'Ferrocarrils de la Generalitat de Catalunya (FGC)',
    // Open data API with CORS enabled; limited to 5,000 requests per day and client.
    // FGC republishes the dataset every 2 minutes, so polling each minute keeps the delay
    // under a minute with 1,440 requests per day at most.
    url: 'https://dadesobertes.fgc.cat/api/explore/v2.1/catalog/datasets/posicionament-dels-trens/exports/json',
    interval: 60000,
    staleAfter: 300000,
    dataUrl: 'https://dadesobertes.fgc.cat/explore/dataset/posicionament-dels-trens/',
  }),
});

// Cercanías areas by the first two digits of their trip IDs (Renfe GTFS).
export const CERCANIAS_AREAS = Object.freeze({
  10: 'Madrid', 20: 'Asturias', 30: 'Sevilla', 31: 'Cádiz', 32: 'Málaga', 40: 'Valencia',
  41: 'Murcia/Alicante', 45: 'Cartagena', 46: 'Ferrol', 47: 'León', 51: 'Rodalies de Catalunya',
  60: 'Bilbao', 61: 'San Sebastián', 62: 'Santander', 70: 'Zaragoza',
});

export const STATUS = Object.freeze({
  IN_TRANSIT_TO: 'En circulación',
  STOPPED_AT: 'Detenido',
  INCOMING_AT: 'En aproximación',
  UNKNOWN: 'Desconocido',
});

// Symbols accompany status colours so the state never depends on colour alone.
export const STATUS_SYMBOLS = Object.freeze({
  IN_TRANSIT_TO: '→', STOPPED_AT: '■', INCOMING_AT: '↓', UNKNOWN: '?',
});

export const CONNECTION_LABELS = Object.freeze({
  loading: 'Cargando', ok: 'Conectada', partial: 'Conexión parcial', error: 'Error de conexión',
  offline: 'Sin conexión', paused: 'En pausa', none: 'Sin fuentes',
});

export const MAP_CONFIG = Object.freeze({
  containerId: 'rail-map',
  center: Object.freeze([40.2, -3.7]),
  zoom: 6,
  minZoom: 5,
  maxZoom: 19,
  // Fractional steps make trackpad and wheel zooming continuous.
  zoomSnap: 0.25,
  zoomDelta: 0.5,
  wheelPxPerZoomLevel: 120,
  flyDuration: 0.8,
  clusterMaxZoom: 10,
  clusterCellSize: 44,
  // Markers are rendered within the viewport plus this share of its size on each side.
  renderMargin: 0.5,
  focusMaxZoom: 13,
  // Postal codes are approximate points, so the map shows the surrounding area.
  postalZoom: 13,
  postalMinZoom: 9,
  tileLayer: Object.freeze({
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }),
});
