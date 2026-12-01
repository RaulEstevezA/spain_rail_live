/**
 * Application entry point.
 * Coordinates startup while delegating all map-specific work to the map module.
 */

import { initializeMap } from './map.js';

/**
 * Starts the first application phase.
 * Later phases can compose additional modules here without coupling them to the map.
 */
function startApplication() {
  initializeMap();
}

startApplication();
