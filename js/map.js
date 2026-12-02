/**
 * Map presentation module.
 * Owns Leaflet initialisation and keeps mapping concerns out of the application entry point.
 */

import { english, translate } from './map-language.js';
import { DELAY, MAP_CONFIG, SOURCES, STATUS, STATUS_SYMBOLS, UPDATE } from './config.js';

/** 'minor' or 'major' for delays worth flagging on the map, otherwise null. */
export function delayBand(delay) {
  if (delay === null || delay < DELAY.minor) return null;
  return delay < DELAY.major ? 'minor' : 'major';
}

/** Text for a published delay, e.g. "5 min de retraso"; null when there is none. */
export function describeDelay(train) {
  if (train.canceled) return translate('Viaje cancelado');
  if (train.delay === null) return null;
  const minutes = Math.round(Math.abs(train.delay) / 60);
  if (train.delay >= DELAY.minor) return minutes + translate(' min de retraso');
  if (train.delay <= -DELAY.minor) return minutes + translate(' min de adelanto');
  return translate('En hora');
}

/** Text for a position that has not changed for a while; null otherwise. */
export function describeStillness(train) {
  if (!train.still) return null;
  const minutes = Math.floor(train.still.for / 60000);
  return (train.still.exact ? translate('Sin cambios desde hace ') : translate('Sin cambios desde hace al menos ')) +
    minutes + ' min' + (train.still.flagged ? translate(' (podría estar desactualizada)') : '');
}

// Short marker badge such as "+5": shown only for delays in a flagged band.
const delayBadge = (train) => delayBand(train.delay) && '+' + Math.round(train.delay / 60);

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
    zoomSnap: MAP_CONFIG.zoomSnap,
    zoomDelta: MAP_CONFIG.zoomDelta,
    wheelPxPerZoomLevel: MAP_CONFIG.wheelPxPerZoomLevel,
    zoomControl: true,
    scrollWheelZoom: true,
  });

  globalThis.L.tileLayer(MAP_CONFIG.tileLayer.url, {
    attribution: MAP_CONFIG.tileLayer.attribution,
    maxZoom: MAP_CONFIG.maxZoom,
  }).addTo(map);

  if (!english) {
    for (const [selector, label] of [['.leaflet-control-zoom-in', 'Acercar'], ['.leaflet-control-zoom-out', 'Alejar']]) {
      const button = map.getContainer().querySelector(selector);
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }
  return map;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Moves the viewport with a short flight unless the visitor prefers reduced motion. */
export function moveView(map, center, zoom) {
  if (reducedMotion.matches) map.setView(center, zoom, { animate: false });
  else map.flyTo(center, zoom, { duration: MAP_CONFIG.flyDuration });
}

/** Reconciles train markers by key, groups crowded ones and keeps open popups in sync. */
export function createTrainLayer(map, formatTimestamp) {
  const markers = new Map();
  const clusters = new Map();
  const moving = new Map();
  const layer = L.layerGroup().addTo(map);
  let frame = 0;

  function setLabel(marker, label) {
    const element = marker.getElement();
    if (element && element.getAttribute('aria-label') !== label) element.setAttribute('aria-label', label);
  }

  function zoomToCluster(cluster) {
    const fitted = map.getBoundsZoom(cluster.bounds, false, L.point(80, 80));
    const zoom = Math.min(Math.max(fitted, MAP_CONFIG.clusterMaxZoom), MAP_CONFIG.focusMaxZoom);
    moveView(map, cluster.bounds.getCenter(), zoom);
  }

  /*
   * Groups markers that share a screen cell below the clustering zoom. Cluster markers are
   * kept between calls and only updated when their count or position changes, so refreshes
   * and zoom changes do not rebuild the DOM. Only markers near the viewport are kept in the
   * page, which keeps panning and zooming smooth with hundreds of trains.
   */
  function groupMarkers() {
    const zoom = map.getZoom();
    const grouping = zoom < MAP_CONFIG.clusterMaxZoom;
    const area = map.getBounds().pad(MAP_CONFIG.renderMargin);
    const cells = new Map();
    for (const entry of markers.values()) {
      if (!entry.marker.isPopupOpen() && !area.contains([entry.train.latitude, entry.train.longitude])) {
        layer.removeLayer(entry.marker);
        continue;
      }
      let key = entry.key;
      // A train with an open popup stays separate so refreshes do not close it.
      if (grouping && !entry.marker.isPopupOpen()) {
        const point = map.project([entry.train.latitude, entry.train.longitude], zoom);
        key = 'cell:' + zoom + ':' + Math.floor(point.x / MAP_CONFIG.clusterCellSize) + ':' +
          Math.floor(point.y / MAP_CONFIG.clusterCellSize);
      }
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(entry);
    }
    const used = new Set();
    for (const [key, entries] of cells) {
      if (entries.length === 1) {
        const [entry] = entries;
        if (!layer.hasLayer(entry.marker)) layer.addLayer(entry.marker);
        setLabel(entry.marker, entry.label);
        continue;
      }
      for (const entry of entries) layer.removeLayer(entry.marker);
      const bounds = L.latLngBounds(entries.map(({ train }) => [train.latitude, train.longitude]));
      const center = bounds.getCenter();
      let cluster = clusters.get(key);
      if (!cluster) {
        cluster = { marker: L.marker(center), count: 0 };
        cluster.marker.on('click', () => zoomToCluster(cluster));
        clusters.set(key, cluster);
        layer.addLayer(cluster.marker);
      } else if (!cluster.marker.getLatLng().equals(center)) {
        cluster.marker.setLatLng(center);
      }
      if (cluster.count !== entries.length) {
        cluster.count = entries.length;
        cluster.marker.setIcon(L.divIcon({
          className: 'train-marker train-cluster', html: String(entries.length), iconSize: [36, 36],
        }));
      }
      cluster.bounds = bounds;
      setLabel(cluster.marker, entries.length + translate(' trenes. Ampliar grupo'));
      used.add(key);
    }
    for (const [key, cluster] of clusters) {
      if (used.has(key)) continue;
      layer.removeLayer(cluster.marker);
      clusters.delete(key);
    }
  }
  // moveend follows every pan, zoom and flight.
  map.on('moveend', groupMarkers);
  // Closing a popup lets its train rejoin a group; deferred so removals finish first.
  map.on('popupclose', () => queueMicrotask(groupMarkers));

  // Changes whenever the marker must be redrawn: status or delay badge.
  const iconSignature = (train) => train.status + '|' + (delayBadge(train) || '') + '|' + !!train.still?.flagged;

  function icon(train) {
    const { status } = train;
    const badge = delayBadge(train);
    return L.divIcon({
      className: 'train-marker ' + status + (train.still?.flagged ? ' train-marker--still' : ''),
      html: '<span class="train-marker__symbol" aria-hidden="true">' +
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">' +
        '<rect x="3" y="1" width="10" height="12" rx="3"/><path d="M3 7h10M6 10h1m2 0h1m-4 3-2 2m6-2 2 2"/>' +
        '</svg>' + STATUS_SYMBOLS[status] + '</span>' +
        // The badge is built from a number, never from feed text.
        (badge ? '<span class="delay-badge delay-badge--' + delayBand(train.delay) +
          '" aria-hidden="true">' + badge + '</span>' : ''),
      iconSize: [36, 30],
    });
  }

  // Common fields first, then the ones only this train's source publishes.
  function popup(train) {
    const details = document.createElement('dl');
    for (const [label, value] of [
      ['Operador', SOURCES[train.source].operator],
      ['Estado', STATUS[train.status]],
      // Only sources that publish delays get the row, so FGC trains do not show it empty.
      ...(SOURCES[train.source].delaysUrl ? [['Retraso', describeDelay(train)]] : []),
      ...train.details,
      ...(train.still ? [['Posición publicada', describeStillness(train)]] : []),
      ['Latitud', train.latitude], ['Longitud', train.longitude],
      ['Hora indicada por la fuente', train.timestamp ? formatTimestamp(train.timestamp) : null],
    ]) {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = translate(label);
      definition.textContent = value == null ? translate('Sin información')
        : label === 'Estado' || label === 'En hora' ? translate(value) : value;
      details.append(term, definition);
    }
    return details;
  }

  // One shared animation frame drives every transition between received positions.
  function step(now) {
    const finish = reducedMotion.matches;
    for (const [entry, motion] of moving) {
      const progress = finish ? 1 : Math.min(1, (now - motion.start) / motion.duration);
      entry.marker.setLatLng([
        motion.from.lat + (motion.to.lat - motion.from.lat) * progress,
        motion.from.lng + (motion.to.lng - motion.from.lng) * progress,
      ]);
      if (progress === 1) moving.delete(entry);
    }
    frame = moving.size ? requestAnimationFrame(step) : 0;
  }

  /*
   * Interpolates only between the previous and the newly received coordinates; it never
   * extrapolates. Hidden, grouped, sub-pixel or implausibly long moves are applied directly.
   */
  function move(entry, target, duration) {
    const from = entry.marker.getLatLng();
    const to = L.latLng(target);
    const pixels = map.latLngToLayerPoint(from).distanceTo(map.latLngToLayerPoint(to));
    const visible = layer.hasLayer(entry.marker) && map.getBounds().pad(0.2).contains(to);
    if (reducedMotion.matches || !visible || pixels < 1 || map.distance(from, to) > UPDATE.maxAnimatedDistance) {
      moving.delete(entry);
      entry.marker.setLatLng(to);
      return;
    }
    moving.set(entry, { from, to, duration, start: performance.now() });
    frame ||= requestAnimationFrame(step);
  }

  function render(trains) {
    const visible = new Set(trains.map((train) => train.key));
    for (const [key, entry] of markers) {
      if (visible.has(key)) continue;
      moving.delete(entry);
      layer.removeLayer(entry.marker);
      markers.delete(key);
    }
    for (const train of trains) {
      let entry = markers.get(train.key);
      if (!entry) {
        entry = { key: train.key, marker: L.marker([train.latitude, train.longitude], { icon: icon(train) }) };
        const created = entry;
        entry.marker.bindPopup(() => popup(created.train));
        markers.set(train.key, entry);
      } else {
        if (iconSignature(entry.train) !== iconSignature(train)) entry.marker.setIcon(icon(train));
        if (entry.train.latitude !== train.latitude || entry.train.longitude !== train.longitude) {
          // Each source moves over most of its own update interval.
          move(entry, [train.latitude, train.longitude], SOURCES[train.source].interval * UPDATE.motionShare);
        }
      }
      entry.train = train;
      entry.label = [train.title, translate(STATUS[train.status]), describeDelay(train),
        train.still?.flagged && describeStillness(train)].filter(Boolean).join(' · ');
      if (entry.marker.isPopupOpen()) entry.marker.getPopup().update();
    }
    groupMarkers();
  }

  function focus(key) {
    const entry = markers.get(key);
    if (!entry) return;
    // The popup opens once the flight ends and the marker is no longer grouped.
    map.once('moveend', () => {
      if (markers.get(key) === entry && layer.hasLayer(entry.marker)) entry.marker.openPopup();
    });
    moveView(map, entry.marker.getLatLng(), Math.max(map.getZoom(), MAP_CONFIG.clusterMaxZoom));
  }

  return { render, focus };
}
