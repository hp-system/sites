// The Black Friday campaign window, in one place: 20 November to 1 December 2026, Athens' calendar.
// While it is live, the header gets a «Black Friday» link after «Ακίνητα» (desktop menu and the phone panel) and the
// app's menu sheet one under Ακίνητα (app.js). After it, black-friday.html shows «Η Black Friday τελείωσε»
// (no redirect, so shared links keep working). ?bf=live|ended|before shows a state on any day, for checks.
// Loaded by app.js on every page, and by black-friday.html itself.
(() => {
  if (window.RWBF) return;
  const START = '2026-11-20', END = '2026-12-01';
  const athens = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' });
  // ?bf= from the address the page was opened with: some pages (list.js) rewrite their query before this file loads.
  const forced = (() => {
    try {
      const first = performance.getEntriesByType('navigation')[0]?.name;
      return new URL(first || location.href).searchParams.get('bf') ?? new URLSearchParams(location.search).get('bf');
    } catch { return null; }
  })();

  function state(now = new Date()) {
    if (['live', 'ended', 'before'].includes(forced) && arguments.length === 0) return forced;
    const day = athens.format(now);  // YYYY-MM-DD in Athens
    return day < START ? 'before' : day > END ? 'ended' : 'live';
  }

  // A copy of the menu's «Ακίνητα» link, right after it: the header's own markup and classes, nothing redrawn.
  function addNav() {
    if (state() !== 'live') return;
    const after = [
      document.querySelector('#main-header-nav .xl\\:block a[href="list.html"]'),
      document.querySelector('#rw-menu-panel a[href="list.html"]'),
    ];
    // rewize.com's desktop menu has no room for a seventh link (29px spare from 1280 to 1439, 28px from 1440):
    // while the link is there, the menu's own spacing tightens, and below 1440 its text goes from 15 to 14px.
    if (after[0] && !document.getElementById('bf-nav-style')) {
      after[0].parentElement.dataset.bfNav = '';
      const css = document.createElement('style');
      css.id = 'bf-nav-style';
      css.textContent = '#main-header-nav [data-bf-nav] > a { padding-left: 6px !important; padding-right: 6px !important; }'
        + '#main-header-nav [data-bf-nav] > a + a { margin-left: 6px !important; }'
        + '@media (max-width: 1439px) { #main-header-nav [data-bf-nav] > a { font-size: 14px !important; padding-left: 3px !important; padding-right: 3px !important; }'
        + ' #main-header-nav [data-bf-nav] > a + a { margin-left: 3px !important; } }';
      document.head.append(css);
    }
    for (const a of after) {
      if (!a || a.nextElementSibling?.dataset.bf != null) continue;
      const b = a.cloneNode(false);
      b.href = 'black-friday.html';
      b.target = '_self';
      b.dataset.bf = '';
      b.textContent = 'Black Friday';
      if (/black-friday(\.html)?$/.test(location.pathname)) b.setAttribute('aria-current', 'page');
      a.after(b);
    }
  }

  window.RWBF = { START, END, state, addNav };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addNav, { once: true }); else addNav();
})();
