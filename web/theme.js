'use strict';
// The colour mode buttons in the settings popover. prefs.js applies the saved choice before first paint.
(function () {
  const root = document.documentElement;
  function mark() {
    const current = root.getAttribute('data-mode') || 'system';
    for (const b of document.querySelectorAll('[data-mode-set]')) {
      const on = b.dataset.modeSet === current;
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
    }
  }
  function set(mode) {
    try {
      if (mode === 'light' || mode === 'dark') localStorage.setItem('prism.mode.v1', mode);
      else localStorage.removeItem('prism.mode.v1');
    } catch { /* private mode: the choice lasts for this page */ }
    if (mode === 'light' || mode === 'dark') root.setAttribute('data-mode', mode);
    else root.removeAttribute('data-mode');
    mark();
  }
  for (const b of document.querySelectorAll('[data-mode-set]')) b.onclick = () => set(b.dataset.modeSet);
  mark();
}());
