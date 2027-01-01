// Dark or light page. Loaded in the head so the page never flashes in the wrong colours.
// Dark is the RedKross house look and the default. The choice stays in this browser only.
(() => {
  const KEY = 'ifcm-theme', root = document.documentElement;
  let theme = 'dark';
  try { if (localStorage.getItem(KEY) === 'light') theme = 'light'; } catch { /* no storage: stay dark */ }
  root.dataset.theme = theme;
  const label = () => {
    for (const b of document.querySelectorAll('[data-theme-toggle]')) b.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  };
  document.addEventListener('DOMContentLoaded', () => {
    label();
    // On a phone the menu scrolls sideways: bring the page you are on into sight.
    const here = document.querySelector('.brand nav a[aria-current=page]'), nav = here && here.parentElement;
    // "Get help" stays in sight at the left edge, so the page is moved clear of it.
    if (nav && nav.scrollWidth > nav.clientWidth && here.offsetLeft + here.offsetWidth > nav.offsetLeft + nav.clientWidth) nav.scrollLeft = here.offsetLeft - nav.offsetLeft - (nav.querySelector('.hl')?.offsetWidth || 0) - 16;
    document.addEventListener('click', e => {
      if (!e.target.closest('[data-theme-toggle]')) return;
      theme = theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = theme;
      try { localStorage.setItem(KEY, theme); } catch { /* the page still changes for this visit */ }
      label();
    });
  });
})();
