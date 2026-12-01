/** Connects the dashboard controls, train layer and polling lifecycle. */
import { createTrainLayer, initializeMap } from './map.js';
import { MAP_CONFIG, STATUS, UPDATE } from './config.js';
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

function startApplication() {
  const map = initializeMap();
  const trainLayer = createTrainLayer(map, formatTimestamp);
  const query = byId('query');
  const filter = byId('status-filter');
  const results = byId('results');
  const locate = byId('locate');
  const counters = new Map();
  const symbols = ['→', '■', '↓', '?'];
  let snapshot = { trains: [] };
  let receivedAt = 0;

  Object.entries(STATUS).forEach(([status, label], index) => {
    filter.add(new Option(label, status));
    const term = document.createElement('dt');
    const count = document.createElement('dd');
    const symbol = document.createElement('span');
    symbol.className = 'status-symbol ' + status;
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = symbols[index];
    term.append(symbol, ' ', label);
    count.textContent = '—';
    byId('legend').append(term, count);
    counters.set(status, count);
  });

  function renderFiltered() {
    const search = query.value.trim().toLowerCase();
    const visible = snapshot.trains.filter((train) =>
      (!filter.value || filter.value === train.status) &&
      (!search || [train.trainId, ...train.tripIds].some((id) => id?.toLowerCase().includes(search))));
    trainLayer.render(visible, snapshot.timestamp);
    const selected = results.value;
    const options = visible.map((train) => new Option(
      [train.trainId, ...train.tripIds].filter(Boolean).join(' · ') || 'Tren sin identificador publicado',
      train.key,
    ));
    results.replaceChildren(new Option('Selecciona un tren', ''), ...options);
    if (visible.some((train) => train.key === selected)) results.value = selected;
    locate.disabled = !results.value;
    byId('visible-count').textContent = receivedAt ? visible.length + ' trenes visibles' : '— trenes visibles';
  }

  function renderFreshness() {
    if (!receivedAt) return;
    const source = timestampMillis(snapshot.timestamp);
    const now = Date.now();
    const potentiallyStale = !source || Math.abs(now - source) > UPDATE.staleAfter ||
      now - receivedAt > UPDATE.staleAfter;
    byId('freshness').textContent = potentiallyStale
      ? 'Frescura sin confirmar. Las posiciones podrían estar desactualizadas.'
      : 'La hora publicada es reciente. La posición puede variar desde la última lectura.';
  }

  const refresh = startPolling({
    onData(data, time) {
      snapshot = data;
      receivedAt = time;
      const counts = Object.fromEntries([...counters.keys()].map((status) => [status, 0]));
      for (const train of data.trains) counts[train.status]++;
      for (const [status, count] of counters) count.textContent = counts[status];
      byId('total').textContent = data.trains.length;
      byId('received').textContent = formatTime(time);
      byId('source-time').textContent = formatTimestamp(data.timestamp);
      byId('data-note').textContent = [
        data.trains.length ? '' : 'La respuesta no contiene trenes válidos.',
        data.invalid ? 'Registros omitidos por coordenadas o identificadores inválidos: ' + data.invalid + '.' : '',
        data.duplicates ? 'Registros repetidos del mismo tren agrupados: ' + data.duplicates + '.' : '',
      ].filter(Boolean).join(' ');
      renderFiltered();
      renderFreshness();
    },
    onStatus(message) {
      byId('connection').textContent = message;
      renderFreshness();
    },
    onSchedule(time) {
      byId('next').textContent = time ? formatTime(time) : '—';
    },
  });
  query.addEventListener('input', renderFiltered);
  filter.addEventListener('change', renderFiltered);
  results.addEventListener('change', () => { locate.disabled = !results.value; });
  locate.addEventListener('click', () => trainLayer.focus(results.value));
  byId('clear').addEventListener('click', () => {
    query.value = filter.value = results.value = '';
    renderFiltered();
  });
  byId('reset-map').addEventListener('click', () =>
    map.setView(MAP_CONFIG.center, MAP_CONFIG.zoom, { animate: false }));
  byId('refresh').addEventListener('click', refresh);
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(map.getContainer());
}

if (globalThis.L) startApplication();
else byId('connection').textContent = 'No se pudo cargar el mapa. Recarga la página para volver a intentarlo.';
