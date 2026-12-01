/**
 * Fetches and normalizes vehicle snapshots from every configured data source.
 * Every train keeps the same shape regardless of its source:
 * { key, source, trainId, tripIds, latitude, longitude, status, stopId, timestamp,
 *   title, search, details: [[label, value], ...] }
 */
import { SOURCES, STATUS, UPDATE } from './config.js';

const identifier = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

// (0, 0) is a common placeholder for a missing GPS fix, not a real position in this feed.
const validCoordinates = (latitude, longitude) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) &&
  Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0);

const madridClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid', hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});

/** Madrid's UTC offset in seconds at an instant: 3600 in winter, 7200 in summer. */
function madridOffsetSeconds(epochSeconds) {
  const parts = Object.fromEntries(madridClock.formatToParts(new Date(epochSeconds * 1000))
    .map(({ type, value }) => [type, Number(value)]));
  const wallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round(wallClock / 1000 - epochSeconds);
}

/**
 * The Renfe long-distance feed publishes the real UTC instant minus Madrid's UTC offset.
 * Adding back the offset in force at that moment restores it in winter and in summer.
 */
function correctMadridOffset(raw) {
  if (!/^\d+$/.test(String(raw ?? ''))) return raw;
  const published = Number(raw);
  return String(published + madridOffsetSeconds(published + madridOffsetSeconds(published)));
}

const HTTP_MESSAGES = Object.freeze({
  403: 'La API no permite el acceso desde este origen.',
  429: 'Se alcanzó el límite de peticiones.',
  502: 'La fuente de datos de Renfe no está disponible temporalmente.',
  503: 'La API no está disponible temporalmente.',
  504: 'Renfe tardó demasiado en responder.',
});

// Cercanías labels look like "C1-23574-PLATF.(6)": line, train number and, sometimes, platform.
function parseCercaniasLabel(label) {
  const text = identifier(label);
  if (!text) return { line: null, platform: null };
  return {
    line: identifier(text.split('-')[0]),
    platform: identifier(/PLATF\.\(([^)]+)\)/.exec(text)?.[1]),
  };
}

/**
 * Converts a Renfe GTFS-Realtime snapshot into valid, uniquely identified trains.
 * Renfe may publish one vehicle several times with different trip variants or lines,
 * so entries are keyed by vehicle and their trip IDs and lines are merged.
 */
export function normalizeSnapshot(payload, source = 'renfe') {
  const commuter = source === 'cercanias';
  const prefix = commuter ? 'Cercanías' : 'Renfe';
  const fixTime = SOURCES[source]?.timestampFix === 'madrid-offset'
    ? correctMadridOffset : (value) => value;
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
    const id = trainId ? 'train:' + trainId : entityId ? 'entity:' + entityId : tripId && 'trip:' + tripId;
    const key = id && source + ':' + id;
    const { latitude, longitude } = vehicle.position ?? {};
    if (!key || !validCoordinates(latitude, longitude)) {
      invalid++;
      continue;
    }
    const { line, platform } = commuter ? parseCercaniasLabel(vehicle.vehicle?.label) : {};
    const existing = trains.get(key);
    if (existing) {
      duplicates++;
      if (tripId && !existing.tripIds.includes(tripId)) existing.tripIds.push(tripId);
      if (line && !existing.lines.includes(line)) existing.lines.push(line);
      existing.stopId ??= identifier(vehicle.stopId);
      existing.platform ??= platform;
      continue;
    }
    trains.set(key, {
      key, source, trainId, latitude, longitude,
      tripIds: tripId ? [tripId] : [],
      lines: line ? [line] : [],
      platform: platform ?? null,
      stopId: identifier(vehicle.stopId),
      status: Object.hasOwn(STATUS, vehicle.currentStatus) ? vehicle.currentStatus : 'UNKNOWN',
      // Cercanías reports the time of each position; otherwise the snapshot time applies.
      timestamp: fixTime(identifier(vehicle.timestamp) ?? payload.header.timestamp),
    });
  }
  for (const train of trains.values()) {
    const name = [...train.lines, train.trainId ?? train.tripIds[0] ?? 'sin identificador'].join(' · ');
    train.title = prefix + ' · ' + name;
    train.listLabel = prefix + ' · ' + [...train.lines, train.trainId, ...train.tripIds].filter(Boolean).join(' · ');
    train.search = [...train.lines, train.trainId, ...train.tripIds].filter(Boolean).join(' ').toLowerCase();
    train.details = [
      ['Tren', train.trainId],
      ...(commuter ? [[train.lines.length > 1 ? 'Líneas' : 'Línea', train.lines.join(', ') || null]] : []),
      [train.tripIds.length > 1 ? 'Viajes' : 'Viaje', train.tripIds.join(', ') || null],
      ['Estación de referencia (ID)', train.stopId],
      ...(commuter ? [['Andén indicado', train.platform]] : []),
    ];
  }
  const rawTimestamp = payload.header.timestamp;
  const timestamp = fixTime(rawTimestamp);
  return {
    trains: [...trains.values()], invalid, duplicates, timestamp, rawTimestamp,
    timestampCorrected: timestamp !== rawTimestamp,
  };
}

// FGC publishes upcoming stops as ';'-separated JSON objects: {"parada": "PC"};{"parada": "GR"}
function parseFgcStops(raw) {
  if (typeof raw !== 'string') return [];
  return raw.split(';').map((part) => {
    try {
      return identifier(JSON.parse(part)?.parada);
    } catch {
      return null;
    }
  }).filter(Boolean);
}

const FGC_PUNCTUALITY = Object.freeze({ True: 'Sí', False: 'No' });
const FGC_CARS = Object.freeze([['MI', 'ocupacio_mi_percent'], ['RI', 'ocupacio_ri_percent'],
  ['M1', 'ocupacio_m1_percent'], ['M2', 'ocupacio_m2_percent']]);

/**
 * Converts the FGC Geotren dataset into trains. Station codes are shown as published,
 * because the dataset does not include station names. FGC reports no data timestamp.
 */
export function normalizeFgc(payload) {
  if (!Array.isArray(payload)) throw new Error('La respuesta de FGC no tiene la estructura esperada.');
  const trains = new Map();
  let invalid = 0;
  let duplicates = 0;
  for (const record of payload) {
    const unit = identifier(record?.ut);
    const recordId = identifier(record?.id);
    const id = unit ?? recordId;
    const latitude = record?.geo_point_2d?.lat;
    const longitude = record?.geo_point_2d?.lon;
    if (!id || !validCoordinates(latitude, longitude)) {
      invalid++;
      continue;
    }
    const key = 'fgc:' + id;
    if (trains.has(key)) {
      duplicates++;
      continue;
    }
    const line = identifier(record.lin);
    const stoppedAt = identifier(record.estacionat_a);
    const nextStops = parseFgcStops(record.properes_parades);
    const occupancy = FGC_CARS.map(([car, field]) => {
      const value = identifier(record[field]);
      return value && /^\d{1,3}$/.test(value) ? car + ' ' + value + ' %' : null;
    }).filter(Boolean);
    trains.set(key, {
      key, source: 'fgc', trainId: unit, latitude, longitude, tripIds: [],
      status: stoppedAt ? 'STOPPED_AT' : 'IN_TRANSIT_TO',
      stopId: stoppedAt ?? nextStops[0] ?? null,
      timestamp: null,
      title: 'FGC · ' + ([line, identifier(record.desti) && '→ ' + identifier(record.desti)]
        .filter(Boolean).join(' ') || id),
      listLabel: ['FGC', [line, identifier(record.desti)].filter(Boolean).join(' → '), unit]
        .filter(Boolean).join(' · '),
      search: [line, unit, recordId].filter(Boolean).join(' ').toLowerCase(),
      details: [
        ['Línea', line],
        ['Origen (código)', identifier(record.origen)],
        ['Destino (código)', identifier(record.desti)],
        ['Estacionado en (código)', stoppedAt],
        ['Próximas paradas (códigos)', nextStops.join(', ') || null],
        ['En hora', FGC_PUNCTUALITY[record.en_hora] ?? null],
        ['Tipo de unidad', identifier(record.tipus_unitat)],
        ['Unidad (ID)', unit],
        ['Ocupación por coche', occupancy.join(' · ') || null],
      ],
    });
  }
  return { trains: [...trains.values()], invalid, duplicates, timestamp: null };
}

const NORMALIZERS = Object.freeze({
  renfe: (payload) => normalizeSnapshot(payload, 'renfe'),
  cercanias: (payload) => normalizeSnapshot(payload, 'cercanias'),
  fgc: normalizeFgc,
});

/** Requests one snapshot of a source with a deadline and optional caller cancellation. */
export async function fetchSource(sourceId, signal) {
  const request = new AbortController();
  const cancel = () => request.abort();
  const deadline = setTimeout(() => request.abort(new DOMException('Timeout', 'TimeoutError')), UPDATE.timeout);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  try {
    let response;
    try {
      response = await fetch(SOURCES[sourceId].url, { signal: request.signal });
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
    return NORMALIZERS[sourceId](payload);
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
