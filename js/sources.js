/**
 * Visitor preference for which data sources are shown, shared by the menu and the map.
 * Disabled sources are never requested, which also saves API calls.
 */
import { SOURCES } from './config.js';

const STORAGE_KEY = 'spainRailLive.sources';

/** Returns the enabled source IDs; every source is enabled until the visitor chooses. */
export function loadEnabledSources() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(stored)) return stored.filter((id) => Object.hasOwn(SOURCES, id));
  } catch {
    // Without storage or with corrupt data, the default selection applies.
  }
  return Object.keys(SOURCES);
}

export function saveEnabledSources(ids) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // The selection still applies to the current page.
  }
}

/**
 * Renders one checkbox per source into `container` and reports every change.
 * Labels come from configuration, never from remote data.
 */
export function renderSourceOptions(container, onChange) {
  const enabled = new Set(loadEnabledSources());
  for (const [id, source] of Object.entries(SOURCES)) {
    const label = document.createElement('label');
    label.className = 'source-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = id;
    input.checked = enabled.has(id);
    input.addEventListener('change', () => {
      const ids = [...container.querySelectorAll('input:checked')].map((box) => box.value);
      saveEnabledSources(ids);
      onChange?.(ids);
    });
    label.append(input, ' ', source.label);
    container.append(label);
  }
}
