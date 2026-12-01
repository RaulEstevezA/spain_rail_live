/** Serializes requests for one data source and manages retry, visibility and network events. */
import { fetchSource } from './api.js';
import { SOURCES, UPDATE } from './config.js';

/**
 * Starts polling one source. Returns { refresh, stop }; after stop() the poller makes no
 * further requests, reports nothing and leaves no listeners or timers behind.
 */
export function startPolling(sourceId, { onData, onStatus, onSchedule }) {
  const { interval } = SOURCES[sourceId];
  let timer;
  let request;
  let failures = 0;
  let allowedAt = 0;
  let scheduledAt = 0;
  let lastSuccessAt = 0;
  let outcome = null;
  let announced = '';
  let stopped = false;
  const canPoll = () => !stopped && !document.hidden && navigator.onLine;

  // Status regions are announced by screen readers, so only report real changes.
  function report(state, message) {
    if (stopped || message === announced) return;
    announced = message;
    onStatus(state, message);
  }

  function schedule(at) {
    clearTimeout(timer);
    scheduledAt = canPoll() ? at : 0;
    if (!stopped) onSchedule(scheduledAt);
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
    let next = Date.now() + interval;
    try {
      const snapshot = await fetchSource(sourceId, active.signal);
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
        const delay = Math.min(UPDATE.maxBackoff, interval * 2 ** failures);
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
      const due = Math.max(lastSuccessAt + interval, allowedAt);
      if (due > Date.now()) {
        if (outcome) report(...outcome);
        schedule(due);
      } else {
        refresh();
      }
    }
  }

  const onPageShow = (event) => {
    if (event.persisted) resume();
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('offline', resume);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', onPageShow);

  function stop() {
    suspend();
    stopped = true;
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
    window.removeEventListener('offline', resume);
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('pageshow', onPageShow);
  }

  resume();
  return { refresh, stop };
}
