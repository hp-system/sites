// The page's address, in one place (rw-route.js): first in every page's <head>, before i18n.js.
// Every script asks RWRoute which page this is and what its query says, and changes the query through it,
// instead of reading location itself. A backend that serves these pages under other addresses (e.g. the
// CRM's own routes) defines window.RWRoute before this file loads; what it leaves out comes from here.
//
//   RWRoute.page(fallback = 'mix')       'mix' | 'list' | 'property' | …: the file name without .html
//                                        ('' → fallback: i18n.js and rw-seo.js pass 'index', panel.js 'me')
//   RWRoute.file(fallback = 'mix.html')  the last part of the path as it is ('me.html', or 'me' on Cloudflare Pages)
//   RWRoute.param(name)                  a query value or null
//   RWRoute.params()                     a fresh URLSearchParams of the query
//   RWRoute.setParams(p, opts)           the query becomes p (URLSearchParams or string) in the address bar, no reload:
//                                        opts.push → pushState (else replaceState); opts.state → the history state
//                                        (default null); opts.hash === false drops the #hash (default: kept)

(() => {
  const R = window.RWRoute = window.RWRoute || {};
  const last = () => location.pathname.split('/').pop();
  R.file ||= (fallback = 'mix.html') => last() || fallback;
  R.page ||= (fallback = 'mix') => (last() || `${fallback}.html`).replace(/\.html$/, '') || fallback;
  R.params ||= () => new URLSearchParams(location.search);
  R.param ||= (name) => new URLSearchParams(location.search).get(name);
  R.setParams ||= (p, opts = {}) => {
    const s = String(p || '');
    const url = location.pathname + (s ? `?${s}` : '') + (opts.hash === false ? '' : location.hash);
    history[opts.push ? 'pushState' : 'replaceState']('state' in opts ? opts.state : null, '', url);
  };
})();
