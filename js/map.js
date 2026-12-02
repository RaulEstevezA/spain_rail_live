/**
 * Map presentation module.
 * Owns Leaflet initialisation and keeps mapping concerns out of the application entry point.
 */

import { english, translate } from './map-language.js';
import { DELAY, MAP_CONFIG, SOURCES, STATUS, STATUS_SYMBOLS, UPDATE } from './config.js';
import { formatMinutes, scheduleOf, stationName, timetableDate } from './timetable.js';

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
export function createTrainLayer(map, formatTimestamp, panel) {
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

  // Station codes from Renfe become names when the timetable index knows them.
  function stationLabel(train, stopId) {
    const name = train.source !== 'fgc' && stationName(stopId);
    return name ? name + ' (' + stopId + ')' : stopId;
  }

  const detail = (train, label) => train.details.find(([name]) => name === label)?.[1] ?? null;
  const heading = (train) => train.title + (train.product ? ' · ' + train.product : '');

  /*
   * Scheduled stops, loaded on demand and cached per trip, since a vehicle runs several
   * trips a day. Resolves to the stops or to 'loading', 'missing' or 'error'; failed
   * downloads are retried with the next data update.
   */
  const schedules = new Map();

  function scheduleState(train) {
    if (train.source === 'fgc') return 'missing';
    const cacheKey = train.key + '|' + train.tripIds.join(',');
    const cached = schedules.get(cacheKey);
    if (cached !== undefined) return cached;
    schedules.set(cacheKey, 'loading');
    scheduleOf(train).then((stops) => {
      schedules.set(cacheKey, stops?.length ? stops : 'missing');
    }).catch(() => {
      schedules.set(cacheKey, 'error');
    }).finally(() => refresh(train.key));
    return 'loading';
  }

  /** Route and live stop of a train, from its timetable or from what its source publishes. */
  function journey(train, schedule) {
    const result = { route: null, position: -1, stop: train.stopId ? { name: stationLabel(train, train.stopId) } : null };
    if (train.source === 'fgc') {
      const origin = detail(train, 'Origen (código)');
      const destination = detail(train, 'Destino (código)');
      result.route = origin && destination ? origin + ' → ' + destination : destination;
      return result;
    }
    if (!Array.isArray(schedule)) return result;
    const name = (stop) => stop.name ?? stop.id;
    result.route = name(schedule[0]) + ' → ' + name(schedule.at(-1));
    // The live stop is where the train is stopped or the next one it is heading to.
    result.position = schedule.findIndex((stop) => stop.id === train.stopId);
    if (result.position >= 0) {
      const stop = schedule[result.position];
      const scheduled = result.position === 0 ? stop.departure : stop.arrival;
      const late = train.delay !== null && Math.abs(train.delay) >= 60 ? train.delay / 60 : 0;
      result.stop = { name: name(stop), scheduled, estimated: late ? scheduled + late : null };
    }
    return result;
  }

  const stopLabel = (train) => train.status === 'STOPPED_AT' ? 'Detenido en' : 'Próxima parada';
  const stopText = (stop) => stop.name + (stop.scheduled === undefined ? '' :
    ' · ' + translate('prevista ') + formatMinutes(stop.scheduled) +
    (stop.estimated ? ' · ' + translate('estimada ') + formatMinutes(stop.estimated) : ''));

  // FGC only says whether a train is on time; Renfe publishes the delay itself.
  const punctuality = (train) => train.source === 'fgc'
    ? ['En hora', detail(train, 'En hora') && translate(detail(train, 'En hora'))]
    : ['Retraso', describeDelay(train) ?? translate('Sin retraso publicado')];

  function definitionList(rows) {
    const list = document.createElement('dl');
    for (const [label, value] of rows) {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = translate(label);
      definition.textContent = value ?? translate('Sin información');
      list.append(term, definition);
    }
    return list;
  }

  /*
   * The popup keeps to the essentials so it does not cover a phone's map; the full
   * details go to the side panel.
   */
  function popup(entry) {
    const { train } = entry;
    const schedule = scheduleState(train);
    const { route, stop } = journey(train, schedule);
    const content = document.createElement('div');
    content.className = 'train-popup';
    const title = document.createElement('p');
    title.className = 'train-popup__title';
    title.textContent = heading(train);
    const rows = [punctuality(train)];
    if (route) rows.push(['Recorrido', route]);
    else if (schedule === 'loading') rows.push(['Recorrido', translate('Cargando horario…')]);
    if (stop) rows.push([stopLabel(train), stopText(stop)]);
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'train-popup__more';
    more.textContent = translate('Ver todos los detalles');
    more.addEventListener('click', () => select(train.key, true));
    content.append(title, definitionList(rows), more);
    return content;
  }

  /*
   * Side panel with every detail of the train last opened on the map. It stays until it is
   * closed, and is rebuilt only when its content changes so focus and scrolling are kept.
   */
  const panelTitle = panel.querySelector('[data-field="title"]');
  const panelBody = panel.querySelector('[data-field="body"]');
  const closedStopLists = new Set();
  const wideLayout = matchMedia('(min-width: 769px)');
  let selected = null;

  panel.querySelector('[data-field="close"]').addEventListener('click', () => {
    selected = null;
    panel.hidden = true;
  });

  function select(key, reveal = false) {
    const entry = markers.get(key);
    if (!entry) return;
    selected = { key, train: entry.train };
    renderPanel();
    // On phones the panel sits below the map, so it is only scrolled to when asked.
    if (reveal || wideLayout.matches) {
      panel.scrollIntoView({ block: reveal ? 'start' : 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
    if (reveal) panelTitle.focus({ preventScroll: true });
  }

  function renderPanel() {
    if (!selected) return;
    const entry = markers.get(selected.key);
    if (entry) selected.train = entry.train;
    const { train } = selected;
    const fresh = document.createElement('div');
    if (!entry) {
      const gone = document.createElement('p');
      gone.className = 'train-panel__notice';
      gone.textContent = translate('Este tren no se muestra ahora en el mapa: puede estar oculto por los filtros o haber dejado de publicarse.');
      fresh.append(gone);
    }
    const details = definitionList([
      ['Operador', SOURCES[train.source].operator],
      ...(train.product ? [['Servicio', train.product]] : []),
      ['Estado', translate(STATUS[train.status])],
      ...(train.source === 'fgc' ? [] : [punctuality(train)]),
      ...train.details.map(([name, text]) => name === 'Estación de referencia (ID)'
        ? ['Estación de referencia', stationLabel(train, text)]
        : [name, name === 'En hora' && text ? translate(text) : text]),
      ...(train.still ? [['Posición publicada', describeStillness(train)]] : []),
      ['Latitud', train.latitude], ['Longitud', train.longitude],
      ['Hora indicada por la fuente', train.timestamp ? formatTimestamp(train.timestamp) : null],
    ]);
    details.className = 'train-panel__details';
    fresh.append(details);
    if (train.source !== 'fgc') fresh.append(scheduleSection(train));
    if (entry) {
      const locate = document.createElement('button');
      locate.type = 'button';
      locate.textContent = translate('Ver en el mapa');
      locate.addEventListener('click', () => {
        map.getContainer().scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
        focus(train.key);
      });
      fresh.append(locate);
    }
    panelTitle.textContent = heading(train);
    if (fresh.innerHTML !== panelBody.innerHTML) panelBody.replaceChildren(...fresh.childNodes);
    panel.hidden = false;
  }

  function scheduleSection(train) {
    const section = document.createElement('div');
    section.className = 'schedule';
    const schedule = scheduleState(train);
    if (!Array.isArray(schedule)) {
      section.textContent = translate({
        loading: 'Cargando horario…',
        error: 'No se pudo cargar el horario.',
        missing: 'Este tren no figura en el horario programado.',
      }[schedule]);
      return section;
    }
    const { route, position, stop } = journey(train, schedule);
    const routeLine = document.createElement('p');
    routeLine.textContent = translate('Recorrido: ') + route;
    section.append(routeLine);
    if (position >= 0) {
      const next = document.createElement('p');
      next.textContent = translate(stopLabel(train)) + ': ' + stopText(stop);
      section.append(next);
    }

    const list = document.createElement('details');
    list.open = !closedStopLists.has(train.key);
    list.addEventListener('toggle', () => {
      if (list.open) closedStopLists.delete(train.key);
      else closedStopLists.add(train.key);
    });
    const summary = document.createElement('summary');
    summary.textContent = translate('Paradas programadas') + ' (' + schedule.length + ')';
    const items = document.createElement('ol');
    items.className = 'schedule__stops';
    schedule.forEach((item, index) => {
      const row = document.createElement('li');
      if (position >= 0 && index < position) row.className = 'schedule__stop--passed';
      if (index === position) {
        row.className = 'schedule__stop--current';
        row.setAttribute('aria-current', 'location');
      }
      const time = document.createElement('time');
      time.textContent = formatMinutes(index === 0 ? item.departure : item.arrival);
      row.append(time, ' ', item.name ?? item.id);
      items.append(row);
    });
    list.append(summary, items);
    section.append(list);

    const date = timetableDate();
    const note = document.createElement('p');
    note.className = 'schedule__note';
    note.textContent = translate('Horario programado por Renfe') +
      (date ? translate(' para el ') + date.slice(6) + '/' + date.slice(4, 6) + '/' + date.slice(0, 4) : '') +
      translate('. Puede variar otros días.');
    section.append(note);
    return section;
  }

  // Shows a schedule that finished loading wherever the train is open.
  function refresh(key) {
    const entry = markers.get(key);
    if (entry?.marker.isPopupOpen()) entry.marker.getPopup().update();
    if (selected?.key === key) renderPanel();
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
    for (const [cacheKey, state] of schedules) if (state === 'error') schedules.delete(cacheKey);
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
        entry.marker.bindPopup(() => popup(created), { minWidth: 200, maxWidth: 260 });
        entry.marker.on('popupopen', () => select(created.key));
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
    renderPanel();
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

  /** The train open in the side panel, for problem reports; null when the panel is closed. */
  const selectedTrain = () => selected && { key: selected.key, title: heading(selected.train) };

  return { render, focus, selected: selectedTrain };
}
