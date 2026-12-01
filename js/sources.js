/**
 * Visitor preference for which data sources are shown, shared by the menu and the map.
 * Disabled sources are never requested, which also saves API calls.
 */
import { SOURCES } from './config.js';

// The disabled sources are stored, so sources added in later versions start enabled.
const STORAGE_KEY = 'spainRailLive.disabledSources';

/** Returns the enabled source IDs; every source is enabled until the visitor disables it. */
export function loadEnabledSources() {
  let disabled = [];
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(stored)) disabled = stored;
  } catch {
    // Without storage or with corrupt data, every source stays enabled.
  }
  return Object.keys(SOURCES).filter((id) => !disabled.includes(id));
}

export function saveEnabledSources(ids) {
  try {
    const disabled = Object.keys(SOURCES).filter((id) => !ids.includes(id));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(disabled));
  } catch {
    // The selection still applies to the current page.
  }
}

/**
 * Renders one checkbox per source into `container` and reports every change.
 * `detailed` renders the menu's card layout.
 * Labels come from configuration, never from remote data.
 */
export function renderSourceOptions(container, onChange, { detailed = false, formatLabel = (label) => label } = {}) {
  const enabled = new Set(loadEnabledSources());
  for (const [id, source] of Object.entries(SOURCES)) {
    const label = document.createElement('label');
    label.className = detailed ? 'source-card' : 'source-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = id;
    input.checked = enabled.has(id);
    input.addEventListener('change', () => {
      const ids = [...container.querySelectorAll('input:checked')].map((box) => box.value);
      saveEnabledSources(ids);
      onChange?.(ids);
    });
    if (detailed) {
      const name = document.createElement('strong');
      name.textContent = source.label;
      label.append(input, name);
    } else {
      label.append(input, ' ', formatLabel(source.label));
    }
    container.append(label);
  }
}
