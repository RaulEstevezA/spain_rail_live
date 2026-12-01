/**
 * Spanish postal code lookup from a local GeoNames extract (data/postal-codes.json).
 * The file is only downloaded on the first search and no external service is queried.
 */

// Five digits; the first two are a province code from 01 to 52.
const POSTAL_CODE = /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/;
const DATA_URL = './data/postal-codes.json';

let catalogue;

function loadCatalogue() {
  catalogue ??= fetch(DATA_URL).then((response) => {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }).catch((error) => {
    // A failed download can be retried on the next search.
    catalogue = undefined;
    throw error;
  });
  return catalogue;
}

export const isPostalCode = (value) => POSTAL_CODE.test(value);

/**
 * Resolves a postal code to { code, name, center: [lat, lon], bounds: [[s, w], [n, e]] | null },
 * or null when the code is not in the catalogue.
 */
export async function findPostalCode(code) {
  const record = (await loadCatalogue())[code];
  if (!Array.isArray(record) || record.length < 3) return null;
  const [latitude, longitude, name, south, west, north, east] = record;
  return {
    code,
    name,
    center: [latitude, longitude],
    bounds: record.length === 7 ? [[south, west], [north, east]] : null,
  };
}
