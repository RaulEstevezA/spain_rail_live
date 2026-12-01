/** Serializes requests and manages retry, visibility and network events. */
import { fetchSnapshot } from './api.js';
import { UPDATE } from './config.js';

export function startPolling({ onData, onStatus, onSchedule }) {
  let timer;
  let request;
  let failures = 0;
  let allowedAt = 0;
  let scheduledAt = 0;
  const canPoll = () => !document.hidden && navigator.onLine;

  function schedule(at) {
    clearTimeout(timer);
    scheduledAt = canPoll() ? at : 0;
    onSchedule(scheduledAt);
    if (scheduledAt) timer = setTimeout(refresh, Math.max(0, at - Date.now()));
  }

  async function refresh() {
    if (!canPoll() || request) return;
    if (Date.now() < allowedAt) {
      schedule(allowedAt);
      return;
    }
    schedule(0);
    const active = new AbortController();
    request = active;
    onStatus('Consultando la API…');
    let next = Date.now() + UPDATE.interval;
    try {
      const snapshot = await fetchSnapshot(active.signal);
      if (active.signal.aborted) return;
      failures = 0;
      allowedAt = 0;
      onData(snapshot, Date.now());
      onStatus('API conectada');
    } catch (error) {
      if (!active.signal.aborted) {
        failures++;
        const delay = Math.min(UPDATE.maxBackoff, UPDATE.interval * 2 ** failures);
        allowedAt = Date.now() + Math.max(delay, error.retryAfter ?? 0);
        next = allowedAt;
        onStatus(error.message);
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
      onStatus('Sin conexión a Internet');
    } else if (document.hidden) {
      suspend();
      onStatus('Consultas en pausa');
    } else {
      refresh();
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
