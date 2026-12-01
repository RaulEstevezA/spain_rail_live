/** Connects the dashboard controls, train layer and polling lifecycle. */
import { createTrainLayer, initializeMap, moveView } from './map.js';
import { CONNECTION_LABELS, MAP_CONFIG, STATUS, STATUS_SYMBOLS, UPDATE } from './config.js';
import { startPolling } from './polling.js';

const byId = (id) => document.getElementById(id);
const clock = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: 'Europe/Madrid', timeZoneName: 'short',
});
const formatTime = (time) => time ? clock.format(time) : 'Sin información';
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

function startApplication() {
  const map = initializeMap();
  const trainLayer = createTrainLayer(map, formatTimestamp);
  const query = byId('query');
  const filter = byId('status-filter');
  const results = byId('results');
  const locate = byId('locate');
  const counters = new Map();
  let snapshot = { trains: [] };
  let visible = [];
  let optionsSignature = '';
  let receivedAt = 0;
  let sourceChangedAt = 0;

  Object.entries(STATUS).forEach(([status, label]) => {
    filter.add(new Option(label, status));
    const term = document.createElement('dt');
    const count = document.createElement('dd');
    const symbol = document.createElement('span');
    symbol.className = 'status-symbol ' + status;
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = STATUS_SYMBOLS[status];
    term.append(symbol, ' ', label);
    count.textContent = '—';
    byId('legend').append(term, count);
    counters.set(status, count);
  });

  function renderFiltered() {
    const search = query.value.trim().toLowerCase();
    visible = snapshot.trains.filter((train) =>
      (!filter.value || filter.value === train.status) &&
      (!search || [train.trainId, ...train.tripIds].some((id) => id?.toLowerCase().includes(search))));
    trainLayer.render(visible, snapshot.timestamp);
    // Rebuilding an open select closes it, so options are only replaced when they change.
    const options = visible.map((train) => [
      train.key,
      [train.trainId, ...train.tripIds].filter(Boolean).join(' · ') || 'Tren sin identificador publicado',
    ]);
    const signature = options.flat().join('\n');
    if (signature !== optionsSignature) {
      optionsSignature = signature;
      const selected = results.value;
      results.replaceChildren(new Option('Selecciona un tren', ''),
        ...options.map(([key, label]) => new Option(label, key)));
      if (options.some(([key]) => key === selected)) results.value = selected;
    }
    locate.disabled = !results.value;
    byId('visible-count').textContent = receivedAt ? visible.length + ' trenes visibles' : '— trenes visibles';
  }

  /*
   * The Renfe timestamp shows a constant offset of unconfirmed origin, so freshness is
   * judged by whether that timestamp keeps advancing, never by comparing it with the clock.
   */
  function renderFreshness() {
    if (!receivedAt) return;
    const now = Date.now();
    const source = timestampMillis(snapshot.timestamp);
    let message;
    if (now - receivedAt > UPDATE.staleAfter) {
      message = 'Sin datos nuevos desde hace ' + formatDuration(now - receivedAt) +
        '. Se muestran las últimas posiciones recibidas.';
    } else if (!source) {
      message = 'Renfe no indica la hora de los datos. No se puede confirmar su frescura.';
    } else if (now - sourceChangedAt > UPDATE.staleAfter) {
      message = 'La hora de Renfe no avanza desde hace ' + formatDuration(now - sourceChangedAt) +
        '. Las posiciones podrían estar desactualizadas.';
    } else {
      message = 'Renfe está actualizando los datos. Las posiciones pueden no corresponder al instante actual.';
    }
    const freshness = byId('freshness');
    if (freshness.textContent !== message) freshness.textContent = message;
  }

  const refresh = startPolling({
    onData(data, time) {
      // An empty but valid response is more likely a publishing glitch than an empty network.
      if (!data.trains.length && snapshot.trains.length) {
        byId('data-note').textContent =
          'La última respuesta no contiene trenes válidos. Se mantienen las posiciones anteriores.';
        return;
      }
      if (data.timestamp !== snapshot.timestamp) sourceChangedAt = time;
      snapshot = data;
      receivedAt = time;
      const counts = Object.fromEntries([...counters.keys()].map((status) => [status, 0]));
      for (const train of data.trains) counts[train.status]++;
      for (const [status, count] of counters) count.textContent = counts[status];
      byId('total').textContent = data.trains.length;
      byId('received').textContent = formatTime(time);
      byId('source-time').textContent = formatTimestamp(data.timestamp);
      const source = timestampMillis(data.timestamp);
      byId('offset').textContent = source
        ? (time >= source ? '' : '−') + formatDuration(Math.abs(time - source)) : 'Sin información';
      byId('data-note').textContent = [
        data.trains.length ? '' : 'La respuesta no contiene trenes válidos.',
        data.invalid ? 'Registros omitidos por coordenadas o identificadores inválidos: ' + data.invalid + '.' : '',
        data.duplicates ? 'Registros repetidos del mismo tren agrupados: ' + data.duplicates + '.' : '',
      ].filter(Boolean).join(' ');
      renderFiltered();
      renderFreshness();
    },
    onStatus(state, message) {
      byId('connection').textContent = message;
      byId('connection-badge').dataset.state = state;
      byId('connection-label').textContent = CONNECTION_LABELS[state];
    },
    onSchedule(time) {
      byId('next').textContent = time ? formatTime(time) : '—';
    },
  });
  query.addEventListener('input', renderFiltered);
  query.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const key = visible.length === 1 ? visible[0].key : results.value;
    if (key) trainLayer.focus(key);
  });
  filter.addEventListener('change', renderFiltered);
  results.addEventListener('change', () => { locate.disabled = !results.value; });
  locate.addEventListener('click', () => trainLayer.focus(results.value));
  byId('clear').addEventListener('click', () => {
    query.value = filter.value = results.value = '';
    renderFiltered();
  });
  byId('reset-map').addEventListener('click', () => moveView(map, MAP_CONFIG.center, MAP_CONFIG.zoom));
  byId('refresh').addEventListener('click', refresh);
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(map.getContainer());
  // Freshness depends on elapsed time, so it is re-evaluated even when no response arrives.
  setInterval(renderFreshness, UPDATE.freshnessCheck);
}

if (globalThis.L) startApplication();
else byId('connection').textContent = 'No se pudo cargar el mapa. Recarga la página para volver a intentarlo.';
