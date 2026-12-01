/**
 * Central application configuration.
 * Map presentation and remote service details live here so other modules avoid literals.
 */

export const API_URL = 'https://spain-rail-live-api.tevezabella.workers.dev';

export const UPDATE = Object.freeze({
  interval: 15000, timeout: 10000, maxBackoff: 120000, staleAfter: 60000, freshnessCheck: 5000,
  // Transitions span most of the update interval so markers glide instead of jumping.
  motionDuration: 12000, maxAnimatedDistance: 5000,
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
  loading: 'Cargando', ok: 'Conectada', error: 'Error de conexión', offline: 'Sin conexión', paused: 'En pausa',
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
  focusMaxZoom: 13,
  tileLayer: Object.freeze({
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }),
});
