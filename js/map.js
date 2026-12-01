/**
 * Map presentation module.
 * Owns Leaflet initialisation and keeps mapping concerns out of the application entry point.
 */

import { MAP_CONFIG, STATUS, UPDATE } from './config.js';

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

const symbols = { IN_TRANSIT_TO: '→', STOPPED_AT: '■', INCOMING_AT: '↓', UNKNOWN: '?' };

/** Reconciles markers by journey ID and keeps selected popups in sync. */
export function createTrainLayer(map, formatTimestamp) {
  const markers = new Map();
  const layer = L.layerGroup().addTo(map);
  const clusters = L.layerGroup().addTo(map);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // Group crowded markers in world-pixel cells so panning keeps groups stable.
  function groupMarkers() {
    clusters.clearLayers();
    const cells = new Map();
    for (const entry of markers.values()) {
      const { latitude, longitude } = entry.train;
      const point = map.project([latitude, longitude]);
      const key = map.getZoom() < 10
        ? Math.floor(point.x / 44) + ':' + Math.floor(point.y / 44)
        : entry.train.key;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(entry);
    }
    for (const entries of cells.values()) {
      if (entries.length === 1) {
        layer.addLayer(entries[0].marker);
        const element = entries[0].marker.getElement();
        element.setAttribute('aria-label', entries[0].label);
        continue;
      }
      const bounds = L.latLngBounds(entries.map(({ train }) => [train.latitude, train.longitude]));
      for (const entry of entries) layer.removeLayer(entry.marker);
      const cluster = L.marker(bounds.getCenter(), {
        icon: L.divIcon({ className: 'train-marker', html: String(entries.length), iconSize: [36, 36] }),
      }).addTo(clusters);
      cluster.getElement().setAttribute('aria-label', entries.length + ' viajes. Ampliar grupo');
      cluster.on('click', () => map.fitBounds(bounds, { maxZoom: 10, animate: false, padding: [40, 40] }));
      // Nearby points may fit without zooming enough to separate their icons.
      cluster.on('click', () => {
        if (map.getZoom() < 10) map.setZoom(10, { animate: false });
      });
    }
  }
  map.on('zoomend', groupMarkers);

  function icon(status) {
    return L.divIcon({
      className: 'train-marker ' + status,
      html: '<span class="train-marker__symbol" aria-hidden="true">' +
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">' +
        '<rect x="3" y="1" width="10" height="12" rx="3"/><path d="M3 7h10M6 10h1m2 0h1m-4 3-2 2m6-2 2 2"/>' +
        '</svg>' + symbols[status] + '</span>',
      iconSize: [36, 30],
    });
  }

  function popup(train, timestamp) {
    const details = document.createElement('dl');
    for (const [label, value] of Object.entries({
      Tren: train.trainId,
      [train.tripIds.length > 1 ? 'Viajes' : 'Viaje']: train.tripIds.join(', ') || null,
      Estado: STATUS[train.status],
      Latitud: train.latitude, Longitud: train.longitude,
      'Estación de referencia (ID)': train.stopId, Operador: 'Renfe',
      'Hora indicada por Renfe': formatTimestamp(timestamp),
    })) {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = value ?? 'Sin información';
      details.append(term, definition);
    }
    return details;
  }

  function move(entry, target) {
    cancelAnimationFrame(entry.frame);
    const origin = entry.marker.getLatLng();
    const distance = map.distance(origin, target);
    if (reducedMotion.matches || distance > UPDATE.maxAnimatedDistance || !distance) {
      entry.marker.setLatLng(target);
      return;
    }
    const start = performance.now();
    function animate(now) {
      const progress = reducedMotion.matches ? 1 : Math.min(1, (now - start) / UPDATE.motionDuration);
      entry.marker.setLatLng([
        origin.lat + (target[0] - origin.lat) * progress,
        origin.lng + (target[1] - origin.lng) * progress,
      ]);
      if (progress < 1) entry.frame = requestAnimationFrame(animate);
    }
    entry.frame = requestAnimationFrame(animate);
  }

  function render(trains, timestamp) {
    const visible = new Set(trains.map((train) => train.key));
    for (const [key, entry] of markers) {
      if (visible.has(key)) continue;
      cancelAnimationFrame(entry.frame);
      layer.removeLayer(entry.marker);
      markers.delete(key);
    }
    for (const train of trains) {
      const target = [train.latitude, train.longitude];
      let entry = markers.get(train.key);
      if (!entry) {
        const marker = L.marker(target, { icon: icon(train.status) }).addTo(layer);
        marker.bindPopup(() => popup(entry.train, entry.timestamp));
        entry = { marker };
        markers.set(train.key, entry);
      } else {
        if (entry.train.status !== train.status) entry.marker.setIcon(icon(train.status));
        if (entry.train.latitude !== train.latitude || entry.train.longitude !== train.longitude) {
          move(entry, target);
        }
      }
      entry.train = train;
      entry.timestamp = timestamp;
      entry.label = 'Tren ' + (train.trainId ?? train.tripIds[0] ?? 'sin identificador') +
        ' · ' + STATUS[train.status];
      if (entry.marker.isPopupOpen()) entry.marker.getPopup().update();
    }
    groupMarkers();
  }

  function focus(key) {
    const entry = markers.get(key);
    if (!entry) return;
    map.setView([entry.train.latitude, entry.train.longitude], Math.max(10, map.getZoom()), { animate: false });
    entry.marker.openPopup();
  }

  return { render, focus };
}
