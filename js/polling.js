/** Serializes requests and manages retry, visibility and network events. */
import { fetchSnapshot } from './api.js';
import { UPDATE } from './config.js';

export function startPolling({ onData, onStatus, onSchedule }) {
  let timer;
  let request;
  let failures = 0;
  let allowedAt = 0;
  let scheduledAt = 0;
  let lastSuccessAt = 0;
  let outcome = null;
  let announced = '';
  const canPoll = () => !document.hidden && navigator.onLine;

  // Status regions are announced by screen readers, so only report real changes.
  function report(state, message) {
    if (message === announced) return;
    announced = message;
    onStatus(state, message);
  }

  function schedule(at) {
    clearTimeout(timer);
    scheduledAt = canPoll() ? at : 0;
    onSchedule(scheduledAt);
    if (scheduledAt) timer = setTimeout(refresh, Math.max(0, at - Date.now()));
  }

  async function refresh() {
    if (!canPoll() || request) return;
    if (Date.now() < allowedAt) {
      // Manual refreshes wait for the retry delay so a failing API is not flooded.
      report('error', 'Reintento programado. Espera a la próxima consulta automática.');
      schedule(allowedAt);
      return;
    }
    schedule(0);
    const active = new AbortController();
    request = active;
    // Announce the request only on first load or when recovering from another message.
    if (!outcome || announced !== outcome[1]) report('loading', 'Consultando la API…');
    let next = Date.now() + UPDATE.interval;
    try {
      const snapshot = await fetchSnapshot(active.signal);
      if (active.signal.aborted) return;
      failures = 0;
      allowedAt = 0;
      lastSuccessAt = Date.now();
      onData(snapshot, lastSuccessAt);
      outcome = ['ok', 'API conectada'];
      report(...outcome);
    } catch (error) {
      if (!active.signal.aborted) {
        failures++;
        const delay = Math.min(UPDATE.maxBackoff, UPDATE.interval * 2 ** failures);
        allowedAt = Date.now() + Math.max(delay, error.retryAfter ?? 0);
        next = allowedAt;
        outcome = ['error', error.message];
        report(...outcome);
      }
    } finally {
      request = null;
      schedule(active.signal.aborted ? Math.max(Date.now(), allowedAt) : next);
    }
  }

  function suspend() {
    schedule(0);
    request?.abort();
  }

  function resume() {
    if (!navigator.onLine) {
      suspend();
      report('offline', 'Sin conexión a Internet');
    } else if (document.hidden) {
      suspend();
      report('paused', 'Consultas en pausa');
    } else {
      // Returning to the tab only refreshes when the regular update is already due.
      const due = Math.max(lastSuccessAt + UPDATE.interval, allowedAt);
      if (due > Date.now()) {
        if (outcome) report(...outcome);
        schedule(due);
      } else {
        refresh();
      }
    }
  }

  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('offline', resume);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) resume();
  });
  resume();
  return refresh;
}
