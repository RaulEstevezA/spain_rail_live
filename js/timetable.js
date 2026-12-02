/**
 * Scheduled timetables from Renfe's static GTFS, prepared by tools/build_timetable.py.
 * The small index (station names and long-distance products) loads with the map; stop
 * lists load only when a train's details are opened, one Cercanías area at a time.
 */

const BASE_URL = './data/timetable/';

// Cercanías trip IDs: area (2 digits), service (2 digits and a letter), number and line.
const CERCANIAS_TRIP = /^(\d{2})\d{2}[A-Z](\d+)([A-Za-z]\w*)$/;

const files = new Map();
let index = null;

function loadFile(name) {
  if (!files.has(name)) {
    files.set(name, fetch(BASE_URL + name).then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).catch((error) => {
      // A failed download can be retried the next time it is needed.
      files.delete(name);
      throw error;
    }));
  }
  return files.get(name);
}

/** Loads the index once; resolves to true when it is available. */
export async function loadTimetableIndex() {
  try {
    index ??= await loadFile('index.json');
  } catch {
    // Without the index, station codes and trains are still shown as published.
  }
  return !!index;
}

export const timetableDate = () => index?.date ?? null;

/** Station name for a GTFS stop ID, or null when unknown. */
export const stationName = (stopId) => (stopId && index?.stations[stopId]) || null;

/** Scheduled product (AVE, Intercity…) of a long-distance train number, or null. */
export function productOf(trainNumber) {
  const position = index?.longDistance[trainNumber];
  return position === undefined ? null : index.products[position] ?? null;
}

/** Cercanías area code ("10" Madrid, "51" Rodalies…) from a trip ID, or null. */
export const cercaniasArea = (tripId) => CERCANIAS_TRIP.exec(tripId ?? '')?.[1] ?? null;

/**
 * Resolves to the train's scheduled stops, [{ id, name, arrival, departure }] with times
 * in minutes after midnight, or null when the timetable has no entry for it.
 */
export async function scheduleOf(train) {
  let file;
  let key;
  if (train.source === 'renfe') {
    [file, key] = ['long-distance.json', train.trainId];
  } else if (train.source === 'cercanias') {
    const match = train.tripIds.map((tripId) => CERCANIAS_TRIP.exec(tripId)).find(Boolean);
    if (!match) return null;
    [file, key] = ['cercanias-' + match[1] + '.json', match[2] + match[3]];
  }
  if (!file || !key) return null;
  if (!(await loadTimetableIndex())) throw new Error('Timetable index unavailable');
  // Areas without a file have no timetable; only real download errors are thrown.
  if (train.source === 'cercanias' && !index.areas?.includes(file.slice(10, 12))) return null;
  const flat = (await loadFile(file))[key];
  if (!Array.isArray(flat)) return null;
  const stops = [];
  for (let at = 0; at + 2 < flat.length; at += 3) {
    stops.push({ id: flat[at], name: stationName(flat[at]), arrival: flat[at + 1], departure: flat[at + 2] });
  }
  return stops;
}

/** "HH:MM" for minutes after midnight; service days may run past 24:00. */
export function formatMinutes(total) {
  const minutes = ((Math.round(total) % 1440) + 1440) % 1440;
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}
