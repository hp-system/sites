// The account panel's shared script, loaded before each panel page's own. The demo account
// (data/demo-user.json) has everything; ?as=buyer|owner|both|new keeps only what such a user would
// have, so every page can be seen as each kind of user. Almost every user is a buyer or an owner;
// few are both; a new account has nothing yet. The choice follows the user from page to page.
// Shared parts: the menu's counts, the Στατιστικά link (only with a listing), the agent card
// (ReWize's contact for a new account) and the switch between users in the demo note.
// With a backend (RWData.live) the account is the real one: no ?as=, no demo note, nothing filtered out
// (the backend's data/demo-user.json has only what this user has).

const RWPanel = (() => {
  const ROLES = [['buyer', 'Αγοραστής'], ['owner', 'Ιδιοκτήτης'], ['both', 'Και τα δύο'], ['new', 'Νέος, χωρίς δεδομένα']];
  const PAGES = /^(me|favorites|searches|properties|stats|profile)\.html/;
  const page = RWRoute.page('me');
  // Without ?as, a page opens as the user who most likely arrives there.
  const DEFAULT = { properties: 'owner', stats: 'owner' };
  const live = RWData.live;
  const asked = live ? null : RWRoute.param('as');
  // Who is signed in (auth.js). An account made a moment ago has nothing yet: it sees the panel as new.
  const session = (() => { try { return JSON.parse(localStorage.getItem('rw-session')); } catch { return null; } })();
  const as = live ? 'both' : ROLES.some(([k]) => k === asked) ? asked : session?.fresh ? 'new' : DEFAULT[page] || 'buyer';
  const buyer = as === 'buyer' || as === 'both';
  const owner = as === 'owner' || as === 'both';
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };

  // What this kind of user has. A new account: signed up today, with a name and an email.
  function account(demo) {
    const since = demo.lastVisit;
    // Hearts given on a property page (property.js) come first; a heart makes a buyer, so a new account sees them too.
    const added = (read('rw-favourites').added || []).filter((f) => !demo.favourites.some((d) => d.id === f.id));
    const favourites = buyer ? [...added, ...demo.favourites] : as === 'new' ? added : [];
    // Searches saved on list.html, after the demo's. Each search has a key that stays put (the demo's
    // index, or the saved one's own), which the panel's choices (names, emails, deletions) are kept by.
    const ownSearches = read('rw-searches').added || [];
    return {
      ...demo,
      user: as === 'new' ? {
        ...newUser(demo), since, passwordChanged: since, phone: '', contactBy: '', hours: [], address: '', vat: '', birth: '',
        notify: { channels: ['email'], newSearches: 'daily', favourites: true, ownerReport: true, news: false },
      } : demo.user,
      favourites,
      searches: buyer ? [...demo.searches.map((s, i) => ({ ...s, key: i })), ...ownSearches] : as === 'new' ? ownSearches : [],
      inquiries: buyer ? demo.inquiries : [],
      chat: buyer ? demo.chat : [],
      ownerChat: owner ? demo.ownerChat : [],
      properties: owner ? demo.properties || [] : [],
      agent: as === 'new' ? null : demo.agent,
    };
  }

  // The new account's name, email and mobile: the one just made (auth.js), else the demo person's.
  function newUser(demo) {
    if (!session?.fresh) return { first: demo.user.first, vocative: demo.user.vocative, last: demo.user.last, email: demo.user.email, mobile: '' };
    const [first, ...rest] = session.name.split(' ');
    const vocative = first.replace(/ος$/, 'ο').replace(/ός$/, 'ό').replace(/ης$/, 'η').replace(/ής$/, 'ή').replace(/ας$/, 'α').replace(/άς$/, 'ά');
    return { first, vocative, last: rest.join(' '), email: session.email, mobile: session.mobile || '' };
  }

  // A link to a panel page keeps the user being shown.
  function link(href) {
    if (live || !PAGES.test(href) || /[?&]as=/.test(href)) return href;
    const [path, hash = ''] = href.split('#');
    return `${path}${path.includes('?') ? '&' : '?'}as=${as}${hash ? `#${hash}` : ''}`;
  }
  const relink = (root) => root.querySelectorAll('a[href]').forEach((a) => { a.setAttribute('href', link(a.getAttribute('href'))); });
  // Links drawn later by the page (cards, messages) are caught when followed.
  ['click', 'auxclick'].forEach((type) => document.addEventListener(type, (e) => {
    const a = e.target.closest('a[href]');
    if (a) a.setAttribute('href', link(a.getAttribute('href')));
  }, true));

  function shell(acc) {
    const $ = (id) => document.getElementById(id);
    const favs = read('rw-favourites'), srch = read('rw-searches');
    const set = (id, n) => { if ($(id)) $(id).textContent = n || ''; };
    set('pn-n-favs', acc.favourites.filter((f) => !(favs.removed || []).includes(f.id)).length);
    set('pn-n-searches', acc.searches.filter((s) => !(srch.removed || []).includes(s.key)).length);
    set('pn-n-props', acc.properties.length);
    // Statistics are about a listing: a user without one does not see the link.
    if ($('pn-l-stats')) $('pn-l-stats').hidden = !acc.properties.some((p) => p.stats) && page !== 'stats';
    if (acc.agent) {
      $('pn-agent-name').textContent = acc.agent.name;
      $('pn-agent-initials').textContent = acc.agent.initials;
      $('pn-agent-role').textContent = acc.agent.role;
      if (page === 'me') $('pn-agent-msg').setAttribute('href', '#chat');
    } else {
      $('pn-agent-label').textContent = 'Έχεις ερώτηση;';
      $('pn-agent-name').textContent = 'Η ομάδα της ReWize';
      $('pn-agent-initials').textContent = 'R';
      $('pn-agent-role').textContent = 'Σου απαντά άνθρωπος, όχι αυτόματος βοηθός';
      $('pn-agent-msg').textContent = 'Επικοινωνία';
      $('pn-agent-msg').setAttribute('href', 'contact.html');
    }
    relink(document);
  }

  // The switch, in the demo note at the top of the page.
  const note = document.querySelector('.pn-demo');
  if (note && live) note.remove();
  else if (note) {
    const nav = document.createElement('nav');
    nav.className = 'pn-as';
    nav.setAttribute('aria-label', 'Δες τη σελίδα ως');
    nav.innerHTML = '<span>Δες τη σελίδα ως</span>' + ROLES.map(([k, label]) => {
      const p = RWRoute.params();
      p.set('as', k);
      return `<a href="?${p}"${k === as ? ' aria-current="true"' : ''}>${label}</a>`;
    }).join('');
    note.appendChild(nav);
  }
  // On phones the menu is a row of tabs: bring this page's tab into view.
  const tab = document.querySelector('.pn-nav [aria-current]');
  if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 16;

  return { as, buyer, owner, page, account, shell, link };
})();
