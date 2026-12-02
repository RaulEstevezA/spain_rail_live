/** Map interface translations. Published identifiers and names are kept verbatim. */
const messages = new Map(Object.entries({
  "Sin información": "Unavailable",
  "En circulación": "In transit",
  "Detenido": "Stopped",
  "En aproximación": "Approaching",
  "Desconocido": "Unknown",
  "Cargando": "Loading",
  "Conectada": "Connected",
  "Conexión parcial": "Partially connected",
  "Error de conexión": "Connection error",
  "Sin conexión": "Offline",
  "En pausa": "Paused",
  "Sin fuentes": "No sources",
  "Selecciona un tren": "Select a train",
  " trenes visibles": " visible trains",
  "— trenes visibles": "— visible trains",
  "Trenes publicados en dos fuentes y mostrados una sola vez: ": "Trains published by two sources and counted once: ",
  " de ": " of ",
  " fuente conectada.": " source connected.",
  " fuentes conectadas.": " sources connected.",
  "Selecciona al menos un operador para ver trenes.": "Select at least one operator to see trains.",
  "Sin datos nuevos desde hace ": "No new data for ",
  ". Se muestran las últimas posiciones recibidas.": ". Showing the last received positions.",
  "La hora de la fuente no avanza": "The source timestamp has not advanced",
  "Las posiciones no cambian": "Positions have not changed",
  " desde hace ": " for ",
  ". Podrían estar desactualizadas.": ". They may be out of date.",
  "Comprobando si la fuente actualiza sus datos. Las posiciones pueden no corresponder al instante actual.": "Checking whether the source is updating. Positions may not be current.",
  "La fuente está actualizando los datos. Las posiciones pueden no corresponder al instante actual.": "The source is updating. Positions may not be current.",
  "La fuente no indica la hora de sus datos. Las posiciones cambian con normalidad, ": "The source provides no timestamp. Positions are updating, ",
  "pero pueden no corresponder al instante actual.": "but may not be current.",
  "La última respuesta no contiene trenes válidos. Se mantienen las posiciones anteriores.": "The latest response contained no valid trains. Showing the previous positions.",
  " (corregida)": " (corrected)",
  "La respuesta no contiene trenes válidos.": "The response contains no valid trains.",
  "Registros omitidos por coordenadas o identificadores inválidos: ": "Records skipped due to invalid coordinates or identifiers: ",
  "Registros repetidos del mismo tren agrupados: ": "Duplicate train records grouped: ",
  "Introduce un código postal español de 5 cifras.": "Enter a five-digit Spanish postcode.",
  "Buscando ": "Searching for ",
  "No se encontró el código postal ": "Postcode not found: ",
  "Mapa centrado en ": "Map centred on ",
  " (ubicación aproximada).": " (approximate location).",
  "No se pudo cargar el listado de códigos postales. Inténtalo de nuevo.": "Could not load postcodes. Try again.",
  "No se pudo cargar el mapa. Recarga la página para volver a intentarlo.": "Could not load the map. Reload the page to try again.",
  " trenes. Ampliar grupo": " trains. Zoom into cluster",
  "Operador": "Operator",
  "Estado": "Status",
  "Latitud": "Latitude",
  "Longitud": "Longitude",
  "Hora indicada por la fuente": "Source timestamp",
  "Tren": "Train",
  "Viaje": "Trip",
  "Viajes": "Trips",
  "Línea": "Line",
  "Líneas": "Lines",
  "Estación de referencia (ID)": "Reference station ID",
  "Andén indicado": "Reported platform",
  "Origen (código)": "Origin code",
  "Destino (código)": "Destination code",
  "Estacionado en (código)": "Stopped at (station code)",
  "Próximas paradas (códigos)": "Upcoming stop codes",
  "En hora": "On time",
  "Sí": "Yes",
  "Tipo de unidad": "Unit type",
  "Unidad (ID)": "Unit ID",
  "Ocupación por coche": "Occupancy by carriage",
  "También publicado en": "Also published by",
  "Renfe · Alta velocidad, larga y media distancia": "Renfe · High-speed, long- and medium-distance",
  "Renfe · Cercanías y Rodalies": "Renfe · Cercanías and Rodalies",
  "Reintento programado. Espera a la próxima consulta automática.": "Retry scheduled. Waiting for the next automatic update.",
  "Consultando la API…": "Contacting the API…",
  "API conectada": "API connected",
  "Sin conexión a Internet": "No internet connection",
  "Consultas en pausa": "Updates paused",
  "La API no permite el acceso desde este origen.": "The API does not allow access from this origin.",
  "Se alcanzó el límite de peticiones.": "Request limit reached.",
  "La fuente de datos de Renfe no está disponible temporalmente.": "The Renfe data source is temporarily unavailable.",
  "La API no está disponible temporalmente.": "The API is temporarily unavailable.",
  "Renfe tardó demasiado en responder.": "Renfe took too long to respond.",
  "La respuesta no tiene la estructura GTFS esperada.": "The response does not use the expected GTFS format.",
  "La respuesta de FGC no tiene la estructura esperada.": "The FGC response does not use the expected format.",
  "No se pudo conectar con la API.": "Could not connect to the API.",
  "La API devolvió un JSON inválido.": "The API returned invalid JSON.",
  "La API tardó demasiado en responder.": "The API took too long to respond.",
  "Retraso": "Delay",
  "Viaje cancelado": "Trip cancelled",
  " min de retraso": " min late",
  " min de adelanto": " min early",
  "No disponibles": "Unavailable",
  " trenes": " trains",
  "La respuesta de retrasos no tiene la estructura GTFS esperada.": "The delays response does not use the expected GTFS format.",
  "Posición publicada": "Published position",
  "Sin cambios desde hace ": "Unchanged for ",
  "Sin cambios desde hace al menos ": "Unchanged for at least ",
  " (podría estar desactualizada)": " (may be out of date)",
  "Servicio": "Service",
  "Estación de referencia": "Reference station",
  "Cargando horario…": "Loading timetable…",
  "Este tren no figura en el horario programado.": "This train is not in the scheduled timetable.",
  "Recorrido: ": "Route: ",
  "Recorrido": "Route",
  "Próxima parada": "Next stop",
  "Detenido en": "Stopped at",
  "prevista ": "scheduled ",
  "estimada ": "estimated ",
  "Paradas programadas": "Scheduled stops",
  "Horario programado por Renfe": "Timetable scheduled by Renfe",
  " para el ": " for ",
  ". Puede variar otros días.": ". It may differ on other days.",
  "Sin clasificar": "Unclassified",
  "Otro núcleo": "Other area",
  "Todos los servicios": "All services",
  "No se pudo cargar el horario.": "Could not load the timetable.",
  "Sin retraso publicado": "No published delay",
  "Ver todos los detalles": "See all details",
  "Ver en el mapa": "Show on map",
  "Spain Rail Live: error o sugerencia": "Spain Rail Live: error or suggestion",
  "Datos técnicos (puedes borrarlos):": "Technical details (you can delete them):",
  "Este tren no se muestra ahora en el mapa: puede estar oculto por los filtros o haber dejado de publicarse.": "This train is not shown on the map right now: it may be hidden by the filters or no longer published."
}));

let stored;
try {
  stored = localStorage.getItem('lang');
} catch {
  // Use the browser language when storage is disabled.
}

export const english = stored === 'en' || (stored !== 'es' && !navigator.language.toLowerCase().startsWith('es'));
export function translate(message) {
  if (!english) return message;
  const http = /^La API respondió con HTTP (\d+)\.$/.exec(message);
  return messages.get(message) ?? (http ? `The API returned HTTP ${http[1]}.` : message);
}

export function localizeMapPage() {
  if (!english) return;
  document.documentElement.lang = 'en';
  document.title = 'Map | Spain Rail Live';
  document.querySelector('meta[name="description"]').content = 'Map of train positions published by Renfe and FGC.';
  document.querySelector('#theme').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
  const translateNodes = (root) => {
    for (const element of root.querySelectorAll('[data-en]')) element.textContent = element.dataset.en;
    for (const element of root.querySelectorAll('[data-en-label]')) {
      element.setAttribute('aria-label', element.dataset.enLabel);
    }
  };
  translateNodes(document);
  translateNodes(document.querySelector('#source-panel-template').content);
}
