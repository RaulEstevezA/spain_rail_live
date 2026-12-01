/** Menu page: lets the visitor choose which operators the map shows and requests. */
import { loadEnabledSources, renderSourceOptions } from './sources.js';

const hint = document.getElementById('source-hint');

// The map is still reachable with no operator selected, but the visitor is told why it is empty.
function updateHint(ids) {
  hint.textContent = ids.length
    ? 'Solo se consultarán los operadores seleccionados.'
    : 'No hay operadores seleccionados: el mapa se mostrará sin trenes.';
}

renderSourceOptions(document.getElementById('source-options'), updateHint);
updateHint(loadEnabledSources());
