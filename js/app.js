/** Connects the dashboard controls, train layer and one poller per enabled data source. */
import { createTrainLayer, delayBand, initializeMap, moveView } from './map.js';
import { CERCANIAS_AREAS, CONNECTION_LABELS, CONTACT_EMAIL, DELAY, MAP_CONFIG, SOURCES, STATUS, STATUS_SYMBOLS, UPDATE } from './config.js';
import { startPolling } from './polling.js';
import { findPostalCode, isPostalCode } from './postal.js';
import { loadEnabledSources, renderSourceOptions } from './sources.js';
import { cercaniasArea, loadTimetableIndex, productOf, timetableDate } from './timetable.js';

import { english, localizeMapPage, translate } from './map-language.js';

localizeMapPage();

const byId = (id) => document.getElementById(id);
const clock = new Intl.DateTimeFormat(english ? 'en-GB' : 'es-ES', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: 'Europe/Madrid', timeZoneName: 'short',
});
const formatTime = (time) => time ? clock.format(time) : translate('Sin información');
const timestampMillis = (raw) => {
  if (typeof raw !== 'number' && !(typeof raw === 'string' && /^\d+$/.test(raw))) return 0;
  const millis = Number(raw) * 1000;
  return millis > 0 && millis <= 8.64e15 ? millis : 0;
};
const formatTimestamp = (raw) => formatTime(timestampMillis(raw));
const formatDuration = (millis) => {
  const seconds = Math.round(millis / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes ? minutes + ' min ' + (seconds % 60) + ' s' : seconds + ' s';
};
const setText = (element, text) => {
  if (element.textContent !== String(text)) element.textContent = text;
};

function startApplication() {
  const map = initializeMap();
  const trainLayer = createTrainLayer(map, formatTimestamp, byId('train-panel'));
  const query = byId('query');
  const filter = byId('status-filter');
  const serviceFilter = byId('service-filter');
  const delayFilter = byId('delay-filter');
  const results = byId('results');
  const locate = byId('locate');
  const counters = new Map();
  // One entry per enabled source, in configuration order.
  const sources = new Map();
  let visible = [];
  let optionsSignature = '';
  let servicesSignature = '';

  Object.entries(STATUS).forEach(([status, label]) => {
    filter.add(new Option(translate(label), status));
    const term = document.createElement('dt');
    const count = document.createElement('dd');
    const symbol = document.createElement('span');
    symbol.className = 'status-symbol ' + status;
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = STATUS_SYMBOLS[status];
    term.append(symbol, ' ', translate(label));
    count.textContent = '—';
    byId('legend').append(term, count);
    counters.set(status, count);
  });

  let mergedCount = 0;

  /*
   * When each train's published position last changed, by train key. `moved` is false
   * until a change has been seen, so the time is then only a lower bound.
   */
  const sightings = new Map();

  function recordSightings(source, trains, time) {
    const current = new Set();
    for (const train of trains) {
      current.add(train.key);
      const seen = sightings.get(train.key);
      if (!seen || seen.latitude !== train.latitude || seen.longitude !== train.longitude) {
        sightings.set(train.key, { latitude: train.latitude, longitude: train.longitude, since: time, moved: !!seen });
      }
    }
    for (const key of sightings.keys()) {
      if (key.startsWith(source.id + ':') && !current.has(key)) sightings.delete(key);
    }
  }

  /*
   * Adds `still` ({ for, exact, flagged }) to trains whose position has not changed for
   * `stillAfter`. Nothing is claimed while the whole source looks stale: the source panel
   * already warns about that, and every train would otherwise be flagged.
   */
  function withStillness(train, now) {
    const seen = sightings.get(train.key);
    const source = sources.get(train.source);
    if (!seen || !source || now - source.changedAt > SOURCES[train.source].staleAfter) return train;
    const elapsed = now - seen.since;
    if (elapsed < UPDATE.stillAfter) return train;
    return { ...train, still: { for: elapsed, exact: seen.moved, flagged: train.status !== 'STOPPED_AT' } };
  }

  /*
   * Service keys used by the service filter: "ld:<product>" for long distance (from the
   * timetable; "ld:" when unknown), "cer:<area>:<line>" for Cercanías and "fgc:<line>".
   * Long-distance trains also get their product in the title and search text.
   */
  function withService(train) {
    if (train.source === 'renfe') {
      const product = productOf(train.trainId);
      if (!product) return { ...train, services: ['ld:'] };
      return {
        ...train, product, services: ['ld:' + product],
        title: 'Renfe · ' + product + ' · ' + (train.trainId ?? train.tripIds[0]),
        listLabel: train.listLabel.replace('Renfe · ', 'Renfe · ' + product + ' · '),
        search: train.search + ' ' + product.toLowerCase(),
      };
    }
    if (train.source === 'cercanias') {
      const area = train.tripIds.map(cercaniasArea).find(Boolean);
      const city = area && CERCANIAS_AREAS[area];
      return {
        ...train, services: train.lines.map((line) => 'cer:' + (area ?? '') + ':' + line),
        search: city ? train.search + ' ' + city.toLowerCase() : train.search,
      };
    }
    return { ...train, services: train.lines.map((line) => 'fgc:' + line) };
  }

  function serviceLabel(key) {
    const [kind, first, second] = key.split(':');
    if (kind === 'ld') return first || translate('Sin clasificar');
    if (kind === 'cer') return (CERCANIAS_AREAS[first] ?? translate('Otro núcleo')) + ' · ' + second;
    return first;
  }

  const SERVICE_GROUPS = [['ld', 'Renfe · Alta velocidad, larga y media distancia'],
    ['cer', 'Renfe · Cercanías y Rodalies'], ['fgc', 'FGC · Ferrocarrils de la Generalitat de Catalunya']];
  const naturalOrder = new Intl.Collator('es', { numeric: true }).compare;

  // Offers only the services present in the current data; keeps the selection if it still exists.
  function renderServiceOptions(trains) {
    const keys = [...new Set(trains.flatMap((train) => train.services))].sort((a, b) => naturalOrder(serviceLabel(a), serviceLabel(b)));
    const signature = keys.join('|');
    if (signature === servicesSignature) return;
    servicesSignature = signature;
    const selected = serviceFilter.value;
    const groups = SERVICE_GROUPS.map(([kind, label]) => {
      const group = document.createElement('optgroup');
      group.label = translate(label);
      group.append(...keys.filter((key) => key.startsWith(kind + ':')).map((key) => new Option(serviceLabel(key), key)));
      return group;
    }).filter((group) => group.children.length);
    serviceFilter.replaceChildren(new Option(translate('Todos los servicios'), ''), ...groups);
    serviceFilter.value = keys.includes(selected) ? selected : '';
  }

  const DELAY_FILTERS = Object.freeze({
    ontime: (train) => train.delay !== null && train.delay < DELAY.minor,
    late: (train) => train.delay !== null && train.delay >= DELAY.minor,
    major: (train) => train.delay !== null && train.delay >= DELAY.major,
    unknown: (train) => train.delay === null,
    still: (train) => !!train.still?.flagged,
  });

  /*
   * Combines every enabled source. A long-distance train with the same number as a
   * Cercanías train less than `crossFeedMergeDistance` away is the same train published
   * twice: the Cercanías entry (line and own timestamp) is kept and gains the long-distance
   * trip. Copies are returned, so each source's snapshot stays untouched.
   */
  function allTrains() {
    const commuter = sources.get('cercanias')?.snapshot.trains ?? [];
    const longDistance = sources.get('renfe')?.snapshot.trains ?? [];
    const merged = new Map();
    const hidden = new Set();
    if (commuter.length && longDistance.length) {
      const byNumber = new Map(commuter.filter((train) => train.trainId).map((train) => [train.trainId, train]));
      for (const train of longDistance) {
        const twin = byNumber.get(train.trainId);
        if (!twin || merged.has(twin.key)) continue;
        const distance = L.latLng(twin.latitude, twin.longitude).distanceTo([train.latitude, train.longitude]);
        if (distance > UPDATE.crossFeedMergeDistance) continue;
        hidden.add(train.key);
        merged.set(twin.key, {
          ...twin,
          // Both feeds publish delays for these trains; Cercanías is preferred, like its position.
          delay: twin.delay ?? train.delay,
          canceled: twin.canceled || train.canceled,
          search: twin.search + ' ' + train.search,
          listLabel: [twin.listLabel, ...train.tripIds].join(' · '),
          details: [...twin.details,
            ['Viaje en larga y media distancia', train.tripIds.join(', ') || null],
            ['También publicado en', translate(SOURCES.renfe.label)]],
        });
      }
    }
    mergedCount = merged.size;
    const now = Date.now();
    return [...sources.values()].flatMap((source) => source.snapshot.trains
      .filter((train) => !hidden.has(train.key))
      .map((train) => withService(withStillness(merged.get(train.key) ?? train, now))));
  }

  const anyReceived = () => [...sources.values()].some((source) => source.receivedAt);

  function renderFiltered() {
    const search = query.value.trim().toLowerCase();
    const trains = allTrains();
    renderServiceOptions(trains);
    const delayTest = DELAY_FILTERS[delayFilter.value];
    visible = trains.filter((train) =>
      (!filter.value || filter.value === train.status) && (!search || train.search.includes(search)) &&
      (!serviceFilter.value || train.services.includes(serviceFilter.value)) && (!delayTest || delayTest(train)));
    trainLayer.render(visible);
    // Rebuilding an open select closes it, so options are only replaced when they change.
    const options = visible.map((train) => [train.key, train.listLabel]);
    const signature = options.flat().join('\n');
    if (signature !== optionsSignature) {
      optionsSignature = signature;
      const selected = results.value;
      results.replaceChildren(new Option(translate('Selecciona un tren'), ''),
        ...options.map(([key, label]) => new Option(label, key)));
      if (options.some(([key]) => key === selected)) results.value = selected;
    }
    locate.disabled = !results.value;
    setText(byId('visible-count'), anyReceived() ? visible.length + translate(' trenes visibles') : translate('— trenes visibles'));
  }

  function renderTotals() {
    const trains = allTrains();
    const counts = Object.fromEntries([...counters.keys()].map((status) => [status, 0]));
    for (const train of trains) counts[train.status]++;
    const received = anyReceived();
    for (const [status, count] of counters) setText(count, received ? counts[status] : '—');
    setText(byId('total'), received ? trains.length : '—');
    // Only counted while some enabled source has delivered delays.
    const delays = [...sources.values()].some((source) => source.snapshot.delayed != null);
    setText(byId('delayed-total'), received && delays
      ? trains.filter((train) => delayBand(train.delay)).length : '—');
    setText(byId('merge-note'), mergedCount
      ? translate('Trenes publicados en dos fuentes y mostrados una sola vez: ') + mergedCount + '.' : '');
  }

  // The header badge and summary combine the state of every enabled source.
  function renderConnection() {
    const states = [...sources.values()].map((source) => source.state);
    let state;
    if (!states.length) state = 'none';
    else if (states.every((value) => value === 'ok')) state = 'ok';
    else if (states.includes('offline')) state = 'offline';
    else if (states.every((value) => value === 'paused')) state = 'paused';
    else if (states.includes('error')) state = states.includes('ok') ? 'partial' : 'error';
    else state = 'loading';
    byId('connection-badge').dataset.state = state;
    setText(byId('connection-label'), translate(CONNECTION_LABELS[state]));
    const connected = states.filter((value) => value === 'ok').length;
    setText(byId('connection'), states.length
      ? connected + translate(' de ') + states.length + (states.length === 1 ? translate(' fuente conectada.') : translate(' fuentes conectadas.'))
      : translate('Selecciona al menos un operador para ver trenes.'));
  }

  /*
   * Freshness is judged by whether the source keeps changing, never by comparing its clock
   * with ours: a clock-based test would depend on Renfe's timestamp correction and FGC
   * publishes no timestamp at all.
   */
  function renderFreshness(source) {
    if (!source.receivedAt) return;
    const { staleAfter } = SOURCES[source.id];
    const now = Date.now();
    const timestamp = timestampMillis(source.snapshot.timestamp);
    let message;
    if (now - source.receivedAt > staleAfter) {
      message = translate('Sin datos nuevos desde hace ') + formatDuration(now - source.receivedAt) +
        translate('. Se muestran las últimas posiciones recibidas.');
    } else if (now - source.changedAt > staleAfter) {
      message = (timestamp ? translate('La hora de la fuente no avanza') : translate('Las posiciones no cambian')) +
        translate(' desde hace ') + formatDuration(now - source.changedAt) + translate('. Podrían estar desactualizadas.');
    } else if (!source.changes) {
      // Nothing can be claimed about updates until a change has actually been observed.
      message = translate('Comprobando si la fuente actualiza sus datos. Las posiciones pueden no corresponder al instante actual.');
    } else if (timestamp) {
      message = translate('La fuente está actualizando los datos. Las posiciones pueden no corresponder al instante actual.');
    } else {
      message = translate('La fuente no indica la hora de sus datos. Las posiciones cambian con normalidad, ') +
        translate('pero pueden no corresponder al instante actual.');
    }
    setText(source.fields.freshness, message);
  }

  function handleData(source, data, time) {
    // An empty but valid response is more likely a publishing glitch than an empty network.
    if (!data.trains.length && source.snapshot.trains.length) {
      setText(source.fields.note,
        translate('La última respuesta no contiene trenes válidos. Se mantienen las posiciones anteriores.'));
      return;
    }
    // Sources without a timestamp count as changed when any published position changes.
    const signature = data.timestamp ??
      data.trains.map((train) => train.key + '@' + train.latitude + ',' + train.longitude).join('|');
    if (signature !== source.signature) {
      if (source.signature) source.changes++;
      source.signature = signature;
      source.changedAt = time;
    }
    source.snapshot = data;
    source.receivedAt = time;
    recordSightings(source, data.trains, time);
    const { fields } = source;
    setText(fields.total, data.trains.length);
    fields['delay-row'].hidden = !SOURCES[source.id].delaysUrl;
    setText(fields.delays, data.delayed == null ? translate('No disponibles')
      : data.delayed + translate(' de ') + data.trains.length + translate(' trenes'));
    setText(fields.received, formatTime(time));
    const timestamp = timestampMillis(data.timestamp);
    setText(fields['source-time'], timestamp
      ? formatTimestamp(data.timestamp) + (data.timestampCorrected ? translate(' (corregida)') : '') : translate('Sin información'));
    fields['raw-row'].hidden = !data.timestampCorrected;
    if (data.timestampCorrected) setText(fields['raw-time'], formatTimestamp(data.rawTimestamp));
    setText(fields.offset, timestamp
      ? (time >= timestamp ? '' : '−') + formatDuration(Math.abs(time - timestamp)) : translate('Sin información'));
    setText(fields.note, [
      data.trains.length ? '' : translate('La respuesta no contiene trenes válidos.'),
      data.invalid ? translate('Registros omitidos por coordenadas o identificadores inválidos: ') + data.invalid + '.' : '',
      data.duplicates ? translate('Registros repetidos del mismo tren agrupados: ') + data.duplicates + '.' : '',
    ].filter(Boolean).join(' '));
    renderFiltered();
    renderTotals();
    renderFreshness(source);
  }

  function enableSource(id) {
    const panel = byId('source-panel-template').content.firstElementChild.cloneNode(true);
    const fields = Object.fromEntries([...panel.querySelectorAll('[data-field]')]
      .map((element) => [element.dataset.field, element]));
    fields.name.textContent = translate(SOURCES[id].label);
    const source = {
      id, panel, fields, state: 'loading', snapshot: { trains: [], timestamp: null },
      receivedAt: 0, changedAt: 0, changes: 0, signature: '',
    };
    sources.set(id, source);
    source.poller = startPolling(id, {
      onData: (data, time) => handleData(source, data, time),
      onStatus(state, message) {
        source.state = state;
        setText(fields.status, translate(message));
        renderConnection();
      },
      onSchedule: (time) => setText(fields.next, time ? formatTime(time) : '—'),
    });
  }

  function disableSource(id) {
    const source = sources.get(id);
    source.poller.stop();
    source.panel.remove();
    sources.delete(id);
    for (const key of sightings.keys()) if (key.startsWith(id + ':')) sightings.delete(key);
  }

  // Applies a new selection: stops removed sources and starts added ones, nothing else.
  function applySources(ids) {
    for (const id of [...sources.keys()]) if (!ids.includes(id)) disableSource(id);
    for (const id of Object.keys(SOURCES)) if (ids.includes(id) && !sources.has(id)) enableSource(id);
    const ordered = Object.keys(SOURCES).filter((id) => sources.has(id));
    byId('source-panels').replaceChildren(...ordered.map((id) => sources.get(id).panel));
    renderFiltered();
    renderTotals();
    renderConnection();
  }

  renderSourceOptions(byId('source-options'), applySources, { formatLabel: translate });
  applySources(loadEnabledSources());

  // Station names and long-distance products arrive with the timetable index.
  loadTimetableIndex().then((loaded) => {
    if (!loaded) return;
    renderFiltered();
    renderTotals();
  });

  query.addEventListener('input', renderFiltered);
  serviceFilter.addEventListener('change', renderFiltered);
  delayFilter.addEventListener('change', renderFiltered);
  query.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const key = visible.length === 1 ? visible[0].key : results.value;
    if (key) trainLayer.focus(key);
  });
  filter.addEventListener('change', renderFiltered);
  results.addEventListener('change', () => { locate.disabled = !results.value; });
  locate.addEventListener('click', () => trainLayer.focus(results.value));
  byId('clear').addEventListener('click', () => {
    query.value = filter.value = serviceFilter.value = delayFilter.value = results.value = byId('postal-code').value = '';
    byId('postal-status').textContent = '';
    renderFiltered();
  });

  // Postal codes only move the map; they never hide trains or change the filters.
  byId('postal-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = byId('postal-code').value.trim();
    const status = byId('postal-status');
    if (!isPostalCode(code)) {
      status.textContent = translate('Introduce un código postal español de 5 cifras.');
      return;
    }
    status.textContent = translate('Buscando ') + code + '…';
    try {
      const place = await findPostalCode(code);
      if (!place) {
        status.textContent = translate('No se encontró el código postal ') + code + '.';
        return;
      }
      const zoom = place.bounds
        ? Math.min(Math.max(map.getBoundsZoom(L.latLngBounds(place.bounds), false, L.point(40, 40)),
          MAP_CONFIG.postalMinZoom), MAP_CONFIG.postalZoom)
        : MAP_CONFIG.postalZoom;
      moveView(map, place.center, zoom);
      status.textContent = translate('Mapa centrado en ') + code + ' · ' + place.name + translate(' (ubicación aproximada).');
    } catch {
      status.textContent = translate('No se pudo cargar el listado de códigos postales. Inténtalo de nuevo.');
    }
  });
  byId('reset-map').addEventListener('click', () => moveView(map, MAP_CONFIG.center, MAP_CONFIG.zoom));
  byId('refresh').addEventListener('click', () => {
    for (const source of sources.values()) source.poller.refresh();
  });
  /*
   * The page sends nothing itself: the contact link opens the visitor's email with the
   * state needed to reproduce a problem, which they can read and delete before sending.
   */
  byId('contact-link').addEventListener('click', (event) => {
    const filters = [['búsqueda', query.value], ['estado', filter.value], ['servicio', serviceFilter.value],
      ['retraso', delayFilter.value]].filter(([, value]) => value).map(([name, value]) => name + '=' + value);
    const selected = trainLayer.selected();
    const details = [
      'Fecha: ' + new Date().toISOString(),
      'Página: ' + location.href,
      'Idioma: ' + (english ? 'en' : 'es') + ' · Tema: ' + (document.documentElement.dataset.theme ?? '—'),
      'Navegador: ' + navigator.userAgent,
      'Ventana: ' + innerWidth + '×' + innerHeight,
      'Horarios: ' + (timetableDate() ?? 'no cargados'),
      'Filtros: ' + (filters.join(', ') || 'ninguno'),
      'Tren seleccionado: ' + (selected ? selected.title + ' (' + selected.key + ')' : 'ninguno'),
      ...(sources.size ? [...sources.values()].map((source) => 'Fuente ' + source.id + ': ' + source.state + ' · ' +
        source.snapshot.trains.length + ' trenes · recibida ' + (source.receivedAt
          ? new Date(source.receivedAt).toISOString() : 'nunca') + ' · ' + source.fields.status.textContent)
        : ['Fuentes: ninguna activa']),
    ];
    event.currentTarget.href = 'mailto:' + CONTACT_EMAIL +
      '?subject=' + encodeURIComponent(translate('Spain Rail Live: error o sugerencia')) +
      '&body=' + encodeURIComponent('\n\n\n-- \n' + translate('Datos técnicos (puedes borrarlos):') + '\n' + details.join('\n'));
  });
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(map.getContainer());
  // Freshness depends on elapsed time, so it is re-evaluated even when no response arrives.
  setInterval(() => sources.forEach(renderFreshness), UPDATE.freshnessCheck);
}

if (globalThis.L) startApplication();
else byId('connection').textContent = translate('No se pudo cargar el mapa. Recarga la página para volver a intentarlo.');
