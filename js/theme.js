/** Applies the system theme until the visitor chooses a preference. */
const key = 'spainRailLive.theme';
const system = matchMedia('(prefers-color-scheme: dark)');
let preference;
try {
  preference = localStorage.getItem(key);
} catch {
  // The system theme remains available when storage is disabled.
}
const button = document.querySelector('#theme');
function applyTheme() {
  const dark = preference === 'dark' || (preference !== 'light' && system.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (button) button.textContent = dark ? 'Modo claro' : 'Modo oscuro';
}
system.addEventListener('change', applyTheme);
if (button) {
  button.hidden = false;
  button.addEventListener('click', () => {
    preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    try {
      localStorage.setItem(key, preference);
    } catch {
      // The selected theme remains active for the current page.
    }
  });
}
applyTheme();
