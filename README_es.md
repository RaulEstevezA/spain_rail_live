# Spain Rail Live · Documentación

Spain Rail Live es una demo independiente que muestra en un mapa las posiciones de trenes publicadas como datos abiertos por Renfe y Ferrocarrils de la Generalitat de Catalunya (FGC). Abarca los servicios disponibles en esas fuentes. Consulta los canales oficiales para planificar viajes.

## Objetivos y funciones

La aplicación presenta las posiciones publicadas y conserva los identificadores de origen. Se ejecuta como un sitio estático en GitHub Pages con HTML, CSS y módulos JavaScript, Leaflet 1.9.4 desde jsDelivr con hashes de integridad, teselas de OpenStreetMap y un Worker de Cloudflare para Renfe.

- Selecciona operadores desde el menú o el mapa. Solo se consultan las fuentes seleccionadas y la selección se guarda en el navegador.
- Busca por tren, viaje o línea y filtra por estado. Pulsa Intro para localizar una coincidencia única. También puedes centrar el mapa en un código postal español.
- Los marcadores distinguen el estado mediante color y símbolo. Por debajo del nivel de zoom 10, los trenes cercanos se agrupan. La ficha de cada tren muestra los campos disponibles en su fuente.
- Cada fuente tiene su propio intervalo de consulta. El mapa muestra el estado de conexión, la recepción más reciente, la hora publicada cuando existe, el desfase y la siguiente consulta. Hay actualización manual, cancelación, reintentos progresivos y soporte para `Retry-After`. Las consultas se pausan en segundo plano o sin conexión.
- Los marcadores se reutilizan y se muestran cerca del área visible. El desplazamiento visual interpola entre posiciones recibidas y respeta `prefers-reduced-motion`.
- La interfaz está disponible en español e inglés y comparte la clave `lang` del portfolio. El menú usa tema oscuro. El tema del mapa sigue la preferencia del sistema hasta que el visitante elige uno.

## Arquitectura

| Archivo | Función |
| --- | --- |
| `index.html`, `js/menu.js` | Menú, selección de operadores e idioma |
| `map.html`, `js/app.js` | Mapa, filtros, búsqueda, estadísticas y mensajes de frescura |
| `js/config.js` | Catálogo de fuentes, tiempos, mapa y estados |
| `js/api.js` | Validación de respuestas y normalización de viajes |
| `js/polling.js` | Consultas por fuente, reintentos y suspensión |
| `js/sources.js` | Preferencias de operadores y casillas compartidas |
| `js/map.js` | Marcadores, agrupaciones, fichas y transiciones |
| `js/map-language.js`, `js/theme.js` | Traducción y tema del mapa |
| `js/postal.js`, `data/postal-codes.json` | Búsqueda local de códigos postales |
| `css/styles.css`, `assets/icons/` | Estilos y recursos estáticos |
| `tools/build_postal_codes.py` | Generación del índice postal |

Las fuentes convergen en un formato común de tren. Los marcadores se indexan por fuente y vehículo y se actualizan en el sitio. Los valores publicados se insertan como texto mediante `textContent`.

## Fuentes de datos

### Renfe

La [fuente GTFS-Realtime de alta velocidad, larga y media distancia](https://data.renfe.com/es/dataset/posicion-vehiculos-av-ld-md) se consulta cada 15 segundos. Publica el identificador de vehículo y viaje, coordenadas, estado y, a veces, el identificador de parada. Se agrupan las variantes de viaje del mismo vehículo y se descartan las entradas sin identificador o con coordenadas inválidas, incluido `(0, 0)`. La fuente carece de nombres de estación, destinos, velocidades, retrasos y horas estimadas de llegada.

La [fuente de Cercanías y Rodalies](https://data.renfe.com/dataset/ubicacion-vehiculos) se consulta cada 20 segundos. La etiqueta del vehículo puede incluir la línea y el andén, y cada posición tiene su propio timestamp. Cuando un tren aparece en varias líneas, se muestran todas en la ficha. Si ambas fuentes de Renfe publican el mismo número a menos de 1 km, se conserva la entrada de Cercanías y se añade el viaje de larga distancia. Si se desactiva Cercanías, vuelve a mostrarse la entrada de larga distancia.

### FGC

La aplicación consulta cada 60 segundos la [API abierta de Geotren](https://dadesobertes.fgc.cat/explore/dataset/posicionament-dels-trens/). La fuente publica línea, coordenadas, códigos de origen, destino y próximas paradas, puntualidad, unidad y ocupación por coche. Un valor en `estacionat_a` indica que el tren está detenido. Para el resto se muestra el estado en circulación.

La fuente carece de timestamp. La aplicación comprueba cambios de posición para evaluar la frescura. En la observación del 1 de diciembre de 2026 la fuente se republicaba aproximadamente cada dos minutos, con algún intervalo más largo. Con una consulta por minuto, la cadencia automática equivale a 1.440 consultas al día, frente al límite de 5.000 por cliente documentado para esta integración.

### Códigos postales

El índice contiene 11.150 códigos españoles de [GeoNames](https://download.geonames.org/export/zip/). Se carga en la primera búsqueda desde el sitio y contiene centros aproximados, nombres de lugar y, en algunos casos, límites. Varios códigos urbanos pueden apuntar al mismo centro de ciudad.

Para regenerar el índice, descarga `ES.zip`, extrae `ES.txt` y ejecuta:

```bash
python3 tools/build_postal_codes.py ES.txt > data/postal-codes.json
```

## Cloudflare Worker y CORS

El navegador consulta FGC directamente porque su API permite peticiones de otros orígenes. Para Renfe usa `https://spain-rail-live-api.tevezabella.workers.dev`, que admite `GET` y `OPTIONS` en `/` y `/cercanias`. El Worker comprueba el origen, limita la espera a 10 segundos para larga distancia y 20 segundos para Cercanías, valida la estructura GTFS básica y devuelve el JSON con la cabecera CORS correspondiente.

Mantiene una caché compartida por ruta. Conserva las respuestas válidas durante 15 segundos para larga distancia y 20 segundos para Cercanías. Esta caché evita que cada visitante genere una petición independiente a Renfe en cada actualización.

## Ejecutar en local

Desde la raíz del repositorio, ejecuta `python3 -m http.server 8000` y abre `http://localhost:8000`. Los módulos necesitan servirse por HTTP. La aplicación se ejecuta sin proceso de compilación ni instalación de paquetes.

Para consultar Renfe desde local, el origen exacto debe estar permitido en el Worker. Si el origen se rechaza, puedes abrir la interfaz y el mapa base, y el panel de Renfe mostrará el error de conexión.

## Desfase temporal

El 1 de diciembre de 2026 se observó que el timestamp de larga distancia avanzaba cada 15 segundos y quedaba aproximadamente 3.600 segundos por detrás de la recepción. Ese día, el tren 14016 fue observado cerca de Vinaròs a la hora prevista, aunque la marca de tiempo indicaba una hora anterior. La fuente de Cercanías se mantenía a unos 30 segundos de la recepción.

La aplicación aplica a larga distancia el desfase de Madrid vigente en el instante publicado mediante `timestampFix: 'madrid-offset'`. La interfaz identifica la hora corregida y muestra también el valor original. La hipótesis de dos horas en verano sigue pendiente de verificación. La frescura se evalúa por la llegada de respuestas y por los cambios de cada fuente.

## Limitaciones y posibles mejoras

- La cobertura se limita a las fuentes abiertas de Renfe y FGC. Los horarios de otros operadores no se usan para estimar posiciones.
- Los identificadores de parada de Renfe y los códigos de estación de FGC se muestran tal como se publican. Se podrían cruzar con catálogos oficiales.
- FGC carece de hora publicada. La posición que se ve durante una transición puede estar entre dos coordenadas recibidas.
- Las teselas de OpenStreetMap conservan su estilo claro en el modo oscuro.
- La corrección de larga distancia solo se ha verificado en invierno. Se puede comunicar el desfase al proveedor y retirar la corrección cuando se resuelva en origen.

## Atribuciones y licencia

- Datos ferroviarios de [Renfe Data](https://data.renfe.com/) y [Dades Obertes FGC](https://dadesobertes.fgc.cat/), y códigos postales de [GeoNames](https://www.geonames.org/), bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Los datos se normalizan para mostrarlos.
- Mapa © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), según su [política de uso de teselas](https://operations.osmfoundation.org/policies/tiles/).
- [Leaflet](https://github.com/Leaflet/Leaflet/blob/v1.9.4/LICENSE) usa la licencia BSD-2-Clause. El código de Spain Rail Live se distribuye bajo la [licencia MIT](./LICENSE).

[Volver al README principal](./README.md)
