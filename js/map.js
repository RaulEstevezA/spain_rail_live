/**
 * Map presentation module.
 * Owns Leaflet initialisation and keeps mapping concerns out of the application entry point.
 */

import { MAP_CONFIG } from './config.js';

/**
 * Creates the interactive map and adds the configured base layer.
 *
 * @returns {L.Map} The initialised Leaflet map instance.
 * @throws {Error} If Leaflet did not load from the CDN.
 */
export function initializeMap() {
  if (!globalThis.L) {
    throw new Error('Leaflet could not be loaded.');
  }

  const map = globalThis.L.map(MAP_CONFIG.containerId, {
    center: MAP_CONFIG.center,
    zoom: MAP_CONFIG.zoom,
    minZoom: MAP_CONFIG.minZoom,
    maxZoom: MAP_CONFIG.maxZoom,
    zoomControl: true,
    scrollWheelZoom: true,
  });

  globalThis.L.tileLayer(MAP_CONFIG.tileLayer.url, {
    attribution: MAP_CONFIG.tileLayer.attribution,
    maxZoom: MAP_CONFIG.maxZoom,
  }).addTo(map);

  return map;
}
