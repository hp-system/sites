// Header (rewize.com markup, class .rwold): mobile menu, language and user menus.
// Shared by every page but mix.html, which has its own copy inside mix.js.
(function header() {
  const $ = (id) => document.getElementById(id);
  const menuBtn = $('rw-menu-btn');
  const path = menuBtn.querySelector('path');
  menuBtn.addEventListener('click', () => {
    const panel = $('rw-menu-panel');
    panel.hidden = !panel.hidden;
    menuBtn.setAttribute('aria-expanded', String(!panel.hidden));
    path.setAttribute('d', panel.hidden ? path.dataset.closed : path.dataset.open);
  });
  const menus = [['rw-lang-btn', 'rw-lang-menu'], ['rw-user-btn', 'rw-user-menu']].map(([b, m]) => [$(b), $(m)]);
  menus.forEach(([btn, menu]) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      menus.forEach(([, m]) => { m.hidden = true; });
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    menu.addEventListener('click', (e) => e.stopPropagation());
  });
  document.addEventListener('click', () => menus.forEach(([b, m]) => { m.hidden = true; b.setAttribute('aria-expanded', 'false'); }));
})();

// Sign-in and sign-up (auth.js, auth.css) load with the header, so every page can open them.
(function auth() {
  if (window.RWAuth || document.querySelector('script[src="auth.js"]')) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'auth.css';
  document.head.appendChild(css);
  const js = document.createElement('script');
  js.src = 'auth.js';
  document.head.appendChild(js);
})();
