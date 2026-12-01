/*
 * Applies the system theme until the visitor chooses a preference.
 * Loaded as a classic blocking script in <head> so the theme is set before the first
 * paint; a deferred module would briefly show the wrong theme.
 */
{
  const key = 'spainRailLive.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = null;
  try {
    preference = localStorage.getItem(key);
  } catch {
    // The system theme remains available when storage is disabled.
  }

  const applyTheme = () => {
    const dark = preference === 'dark' || (preference !== 'light' && system.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const button = document.getElementById('theme');
    if (button) {
      const english = document.documentElement.lang === 'en';
      button.textContent = dark ? (english ? 'Light mode' : 'Modo claro')
        : (english ? 'Dark mode' : 'Modo oscuro');
    }
  };

  system.addEventListener('change', applyTheme);
  applyTheme();

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    if (!button) return;
    button.hidden = false;
    applyTheme();
    button.addEventListener('click', () => {
      preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The selected theme remains active for the current page.
      }
    });
  });
}
