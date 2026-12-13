/** Menu page: lets the visitor choose which operators the map shows and requests. */
import { SOURCES } from './config.js';
import { loadEnabledSources, renderSourceOptions } from './sources.js';

const hint = document.getElementById('source-hint');
const total = Object.keys(SOURCES).length;
const languageGroup = document.querySelector('.home-language');
const languageButtons = [...languageGroup.querySelectorAll('button')];
const translations = [...document.querySelectorAll('[data-en]')].map((element) =>
  ({ element, es: element.textContent, en: element.dataset.en }));
const englishSources = {
  renfe: 'Renfe · High-speed, long- and medium-distance',
  cercanias: 'Renfe · Cercanías and Rodalies',
  fgc: 'FGC',
};
let language = 'es';
let selection = loadEnabledSources();

// The map is still reachable with no operator selected, but the visitor is told why it is empty.
function updateHint(ids) {
  selection = ids;
  if (language === 'en') {
    hint.textContent = ids.length
      ? `${ids.length} of ${total} operators selected`
      : 'Select an operator to see trains on the map.';
    return;
  }
  hint.textContent = ids.length
    ? ids.length + ' de ' + total + (total === 1 ? ' operador seleccionado' : ' operadores seleccionados')
    : 'Ningún operador seleccionado: el mapa se abrirá sin trenes.';
}

renderSourceOptions(document.getElementById('source-options'), updateHint, { detailed: true });

function applyLanguage(next) {
  language = next;
  document.documentElement.lang = next;
  document.querySelector('meta[name="description"]').content = next === 'en'
    ? 'Technical demo that integrates and visualises live railway data from Renfe and FGC.'
    : 'Demo técnica que integra y visualiza datos ferroviarios en vivo de Renfe y FGC.';
  languageGroup.setAttribute('aria-label', next === 'en' ? 'Language' : 'Idioma');
  for (const button of languageButtons) {
    button.setAttribute('aria-pressed', String(button.lang === next));
  }
  for (const translation of translations) translation.element.textContent = translation[next];
  for (const card of document.querySelectorAll('#source-options .source-card')) {
    const id = card.querySelector('input').value;
    card.querySelector('strong').textContent = next === 'en'
      ? englishSources[id] ?? SOURCES[id].label : SOURCES[id].label;
  }
  updateHint(selection);
}

let stored;
try {
  stored = localStorage.getItem('lang');
} catch {
  // Language selection is available for this visit even without storage.
}
applyLanguage(stored === 'en' || stored === 'es' ? stored
  : navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en');

for (const button of languageButtons) {
  button.addEventListener('click', () => {
    if (language === button.lang) return;
    try {
      localStorage.setItem('lang', button.lang);
    } catch {
      // The visible page still changes language.
    }
    const update = () => applyLanguage(button.lang);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(update);
    } else {
      update();
    }
  });
}
