/* Match the main Siamsil appearance store before first paint. No church records are read or written. */
(function () {
  'use strict';
  const key = 'siamsil.theme', legacyKey = 'siamsil-app-theme';
  function apply() {
    let mode = 'light';
    try {
      const saved = localStorage.getItem(key);
      const legacy = saved === null ? localStorage.getItem(legacyKey) : null;
      mode = (saved ?? legacy) === 'dark' ? 'dark' : 'light';
      if (saved === null && legacy !== null) localStorage.setItem(key, mode);
    } catch { /* storage may be disabled; Standard Light is the default */ }
    const root = document.documentElement;
    root.setAttribute('data-app-theme', mode);
    root.style.colorScheme = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#0B1626' : '#183153');
  }
  apply();
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === legacyKey || event.key === null) apply();
  });
  window.addEventListener('pageshow', apply);
})();
