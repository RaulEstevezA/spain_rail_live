/**
 * Fetches and normalizes Renfe vehicle snapshots.
 */
import { API_URL, STATUS, UPDATE } from './config.js';

const identifier = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

// (0, 0) is a common placeholder for a missing GPS fix, not a real position in this feed.
const validCoordinates = (latitude, longitude) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) &&
  Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0);

const HTTP_MESSAGES = Object.freeze({
  403: 'La API no permite el acceso desde este origen.',
  429: 'Se alcanzó el límite de peticiones.',
  502: 'La fuente de datos de Renfe no está disponible temporalmente.',
  503: 'La API no está disponible temporalmente.',
  504: 'Renfe tardó demasiado en responder.',
});

/**
 * Converts a GTFS snapshot into valid, uniquely identified trains.
 * Renfe may publish one vehicle several times with different trip variants,
 * so entries are keyed by vehicle and their trip IDs are merged.
 */
export function normalizeSnapshot(payload) {
  if (!payload?.header || typeof payload.header !== 'object' ||
      Array.isArray(payload.header) || !Array.isArray(payload.entity)) {
    throw new Error('La respuesta no tiene la estructura GTFS esperada.');
  }
  const trains = new Map();
  let invalid = 0;
  let duplicates = 0;
  for (const entity of payload.entity) {
    const vehicle = entity?.vehicle;
    if (!vehicle) {
      invalid++;
      continue;
    }
    const trainId = identifier(vehicle.vehicle?.id);
    const tripId = identifier(vehicle.trip?.tripId);
    const entityId = identifier(entity.id);
    const key = trainId ? 'train:' + trainId : entityId ? 'entity:' + entityId : tripId && 'trip:' + tripId;
    const { latitude, longitude } = vehicle.position ?? {};
    if (!key || !validCoordinates(latitude, longitude)) {
      invalid++;
      continue;
    }
    const existing = trains.get(key);
    if (existing) {
      duplicates++;
      if (tripId && !existing.tripIds.includes(tripId)) existing.tripIds.push(tripId);
      existing.stopId ??= identifier(vehicle.stopId);
      continue;
    }
    trains.set(key, {
      key, trainId, latitude, longitude,
      tripIds: tripId ? [tripId] : [],
      stopId: identifier(vehicle.stopId),
      status: Object.hasOwn(STATUS, vehicle.currentStatus) ? vehicle.currentStatus : 'UNKNOWN',
    });
  }
  return { trains: [...trains.values()], invalid, duplicates, timestamp: payload.header.timestamp };
}

/** Requests one snapshot with a deadline and optional caller cancellation. */
export async function fetchSnapshot(signal) {
  const request = new AbortController();
  const cancel = () => request.abort();
  const deadline = setTimeout(() => request.abort(new DOMException('Timeout', 'TimeoutError')), UPDATE.timeout);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  try {
    let response;
    try {
      response = await fetch(API_URL, { signal: request.signal });
    } catch (error) {
      if (request.signal.aborted) throw error;
      throw new Error('No se pudo conectar con la API.');
    }
    if (!response.ok) {
      const error = new Error(HTTP_MESSAGES[response.status] ?? 'La API respondió con HTTP ' + response.status + '.');
      const retry = response.headers.get('Retry-After');
      error.retryAfter = retry ? Math.max(0, /^\d+$/.test(retry)
        ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) || 0 : 0;
      throw error;
    }
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      if (request.signal.aborted) throw error;
      throw new Error('La API devolvió un JSON inválido.');
    }
    return normalizeSnapshot(payload);
  } catch (error) {
    if (request.signal.reason?.name === 'TimeoutError') {
      throw new Error('La API tardó demasiado en responder.');
    }
    throw error;
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', cancel);
  }
}
