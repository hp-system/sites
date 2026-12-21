// "Επισκόπηση" (me.html), the first page of the account panel. It works out who the user is from
// what they have: favourites, saved searches or requests make a buyer, a property makes an owner
// (almost everyone is one or the other; few are both), nothing at all makes a new account. Each
// gets its own page: what changed since the last visit, the next appointments, the agent, then the
// way on to the other panel pages and to the rest of the site.
// Listings are real (data/listings.json); the user, the agent, the messages, the requests and the
// property's statistics are a demo (data/demo-user.json); panel.js keeps what the user chosen
// with ?as=buyer|owner|both|new would have.

const $ = (id) => document.getElementById(id);
const thumbs = () => {};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(n)} €`;
const pct = (x) => `${x > 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%`;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const day = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(iso.slice(0, 10)).toLocaleDateString('el-GR', opts);
const daysBetween = (a, b) => Math.round((new Date(b.slice(0, 10)) - new Date(a.slice(0, 10))) / 864e5);
const RES = ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'];
const isHome = (l) => l.mode === 'sale' && RES.includes(l.type);
const AREA = { 'Μαρτίου': '25ης Μαρτίου' };
const same = (a, b) => a.slice(0, -1) === b.slice(0, -1);  // Θάσος and Δήμος Θάσου
const place = (l) => (l.area && !same(l.area, l.muni) ? `${AREA[l.area] || l.area}, ${l.muni}` : l.area || l.muni || l.pref);
const listingUrl = (id) => `https://rewize.com/akinito/${id}`;
const what = (l) => `${l.type} ${num(l.sqm)} τ.μ.`;
// A value the backend gave us. null/undefined/'' (and an empty list) mean "unknown", never zero: show nothing or «—».
const known = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const numOr = (n) => (known(n) ? num(n) : '—');
// Daily statistics: a backend may send the arrays empty, which means none yet (not zero every day).
const daily = (p) => known(p.stats?.views);
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };

function photo(l) {
  return `<img width="800" height="600" src="${RWData.photo(l.id, l.img)}" srcset="${RWData.srcset(l.id, l.img)}" sizes="(max-width: 760px) 92vw, 340px" alt="" loading="lazy">`;
}

// A place filter from its key, as list.html writes it (the same as searches.html).
function placeFromKey(key) {
  const [kind, a, b, c] = key.split('|');
  if (kind === 'pref') return { key, label: `${a}, όλος ο νομός`, test: (l) => l.pref === a };
  if (kind === 'muni') return { key, label: `Δήμος ${a}`, test: (l) => l.muni === a && l.pref === b };
  if (kind === 'area') return { key, label: `${AREA[a] || a}, Δήμος ${b}`, test: (l) => l.area === a && l.muni === b && l.pref === c };
  return null;
}

// The papers a sale needs and what makes a listing complete: the same lists as properties.html.
const DOCS = [['title', 'συμβόλαιο'], ['enfia', 'ΕΝΦΙΑ'], ['topo', 'τοπογραφικό'], ['engineer', 'βεβαίωση μηχανικού'], ['permit', 'οικοδομική άδεια'], ['plans', 'κατόψεις'], ['pea', 'ΠΕΑ']];
const QUALITY = [
  ['photos', 20, (q) => q.photos >= 15, 'Ανέβασε τουλάχιστον 15 φωτογραφίες'],
  ['description', 15, (q) => q.description, 'Γράψε μια περιγραφή'],
  ['map', 10, (q) => q.map, 'Σημείωσε τη θέση στον χάρτη'],
  ['features', 10, (q, l) => (l.ft || []).length >= 5, 'Συμπλήρωσε τα χαρακτηριστικά'],
  ['energy', 20, (q, l) => !!l.en, 'Βάλε την ενεργειακή κλάση (από το ΠΕΑ)'],
  ['floorplan', 15, (q) => q.floorplan, 'Πρόσθεσε κάτοψη'],
  ['video', 10, (q) => q.video, 'Πρόσθεσε βίντεο ή εικονική περιήγηση'],
];

// Articles worth reading first, by kind of user; the newest of the category stand in for any missing.
const READS = {
  buyer: ['ti-na-proseksis-prin-agoraseis-spiti', 'poso-kostizei-agora-spitiou-ellada-2026', 'elegxos-akinitou-prin-tin-agora', 'agora-spitiou-me-daneio'],
  renter: ['enoikiasi-spitiou-ellada-odigos-2026'],
  owner: ['fakelos-akitinou-organosi-epityxia', 'kaek-akinitou-ti-einai-pos-to-vriskeis', 'mida-aade-odigos-idioktites-akineton'],
};


let demo, listings, byId, today;


Promise.all([
  fetch('data/demo-user.json').then((r) => r.json()),
  fetch('data/listings.json').then((r) => r.json()),
  fetch(RWI18n.data('blog.json')).then((r) => r.json()).catch(() => ({ articles: [] })),
  fetch(RWI18n.data('areas.json')).then((r) => r.json()).catch(() => []),
]).then(([d, data, blog, areas]) => {
  demo = d;
  listings = data.listings;
  byId = new Map(listings.map((l) => [l.id, l]));
  today = data.snapshot;
  const me = account(RWPanel.account(d));
  me.role = me.props.length && me.buyer ? 'both' : me.props.length ? 'owner' : me.buyer ? 'buyer' : 'new';
  RWPanel.shell(me.acc);
  head(me);
  pulse(me);
  if (me.role === 'new') start(me);
  if (me.props.length) owner(me);
  if (me.agent) now(me);
  if (me.buyer) buyer(me);
  suggestions(me);
  site(me, blog.articles, areas);
}).catch((e) => { console.error(e); $('me-error').hidden = false; });

// ---------- What this user has ----------

function account(acc) {
  const favStore = read('rw-favourites');
  const searchStore = read('rw-searches');
  const favIds = new Set(demo.favourites.map((f) => f.id));
  const favs = acc.favourites.filter((f) => !(favStore.removed || []).includes(f.id)).map((f) => ({ ...f, l: byId.get(f.id) }));
  const searches = acc.searches.map((s) => ({ ...s, i: s.key }))
    .filter((s) => !(searchStore.removed || []).includes(s.i))
    .map((s) => {
      const f = RWSearch.fromParams(new URLSearchParams(s.query), placeFromKey);
      const all = listings.filter((l) => RWSearch.matches(l, f)).sort((a, b) => b.id - a.id);
      return { ...s, name: (searchStore.names || {})[s.i] ?? s.name, f, all, fresh: all.filter((l) => l.id > s.lastSeenId && !favIds.has(l.id)) };
    });
  const inquiries = acc.inquiries.filter((q) => byId.has(q.id));
  const props = acc.properties.map((p) => ({ ...p, l: byId.get(p.id) })).filter((p) => p.l || p.draft);
  const chat = [...acc.chat, ...acc.ownerChat].sort((a, b) => a.at.localeCompare(b.at));
  return {
    acc, user: acc.user, favs, searches, inquiries, props, chat, agent: acc.agent,
    buyer: favs.length + searches.length + inquiries.length > 0,
  };
}

// ---------- Hello ----------

function head(me) {
  $('ov-date').textContent = day(today, { weekday: 'long', day: 'numeric', month: 'long' });
  if (me.role === 'new') {
    $('ov-title').innerHTML = `Καλώς ήρθες, <span class="soft">${esc(me.user.vocative)}</span>`;
    $('ov-sum').textContent = 'Ο λογαριασμός σου είναι έτοιμος. Ό,τι αποθηκεύεις στο site, το βρίσκεις εδώ.';
    return;
  }
  const days = daysBetween(demo.lastVisit, today);
  $('ov-title').innerHTML = `Καλώς ήρθες ξανά, <span class="soft">${esc(me.user.vocative)}</span>`;
  $('ov-sum').textContent = `Από την τελευταία σου επίσκεψη, ${day(demo.lastVisit, { weekday: 'long', day: 'numeric', month: 'long' })} (πριν από ${plural(days, 'ημέρα', 'ημέρες')}):`;
}

// ---------- What changed: four figures, each a link to where it is ----------

// A property's daily figures for the n days up to today, and for the n days before them.
function window_(p, n) {
  const s = p.stats;
  const end = daysBetween(s.start, today) + 1;
  const cut = (a) => a.slice(Math.max(0, end - n), end);
  const prev = (a) => a.slice(Math.max(0, end - 2 * n), Math.max(0, end - n));
  return { views: sum(cut(s.views)), before: end > n ? sum(prev(s.views)) : null, daily: cut(s.views) };
}
const since = (dates, from) => dates.filter((d) => d > from && d <= today).length;

function appointments(me) {
  const out = me.inquiries.filter((q) => q.kind === 'Υπόδειξη' && q.date > today)
    .map((q) => ({ at: q.date, l: byId.get(q.id), mine: false, note: q.note }));
  me.props.forEach((p) => (p.events || []).filter((e) => e.kind === 'viewing' && e.at && e.at > today)
    .forEach((e) => out.push({ at: e.at, l: p.l, mine: true, note: e.text })));
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

function when(at) {
  const diff = daysBetween(today, at);
  return {
    day: diff === 0 ? 'Σήμερα' : diff === 1 ? 'Αύριο' : day(at, { weekday: 'short', day: 'numeric', month: 'short' }),
    time: at.length > 10 ? at.slice(11, 16) : '',
  };
}

function pulse(me) {
  if (me.role === 'new') return;
  const tiles = [];
  if (me.buyer) {
    const fresh = sum(me.searches.map((s) => s.fresh.length));
    tiles.push({ href: '#searches', n: fresh, label: fresh === 1 ? 'νέο ακίνητο στις αναζητήσεις σου' : 'νέα ακίνητα στις αναζητήσεις σου' });
    if (me.role === 'buyer') {
      const drops = me.favs.filter((f) => f.l && !f.l.ask && f.l.price < f.savedPrice).length;
      tiles.push({ href: '#favs', n: drops, label: drops === 1 ? 'μείωση τιμής στα αγαπημένα σου' : 'μειώσεις τιμής στα αγαπημένα σου' });
    }
  }
  const live = me.props.filter(daily);
  if (live.length) {
    const w = live.map((p) => window_(p, 7));
    const views = sum(w.map((x) => x.views));
    const before = sum(w.map((x) => x.before || 0));
    tiles.push({ href: 'stats.html?period=7', n: views, label: `προβολές της αγγελίας σου σε 7 ημέρες${before ? ` <i>${pct(views / before - 1)} από την προηγούμενη εβδομάδα</i>` : ''}` });
    if (me.role === 'owner') {
      const asks = sum(live.map((p) => since(p.stats.requests, demo.lastVisit)));
      tiles.push({ href: 'properties.html', n: asks, label: asks === 1 ? 'νέα ζήτηση πληροφοριών για το ακίνητό σου' : 'νέες ζητήσεις πληροφοριών για το ακίνητό σου' });
    }
  }
  // A new account that has saved something is a buyer already, but has no agent yet: no messages tile.
  const unread = me.chat.filter((m) => m.unread).length;
  if (me.agent) tiles.push({ href: '#chat', n: unread, label: unread === 1 ? `νέο μήνυμα από την ${esc(me.agent.first)}` : `νέα μηνύματα από την ${esc(me.agent.first)}` });
  const next = appointments(me)[0];
  const noAppt = me.buyer || me.props.some((p) => known(p.viewings));  // "none booked" only when we would know
  $('ov-pulse').innerHTML = tiles.map((t) => `<a class="ov-tile${t.n ? ' is-on' : ''}" href="${t.href}"><strong>${num(t.n)}</strong><span>${t.label}</span></a>`).join('')
    + (next ? (() => { const w = when(next.at); return `<a class="ov-tile ov-tile--date" href="#next"><strong>${esc(w.day)}${w.time ? ` ${w.time}` : ''}</strong><span>${next.mine ? 'υπόδειξη του ακινήτου σου' : 'υπόδειξη'}, ${esc(next.l.area || next.l.muni)}</span></a>`; })()
      : noAppt ? `<a class="ov-tile" href="#next"><strong>–</strong><span>κανένα κλεισμένο ραντεβού</span></a>` : '');
  $('ov-pulse').hidden = false;
}

// ---------- A new account: two ways in, and the details that help us help them ----------

function start(me) {
  $('ov-start').hidden = false;
  const u = me.user;
  const items = [
    [true, 'Email', `${u.email}. Εδώ σου στέλνουμε ό,τι ζητήσεις.`],
    [!!u.mobile, 'Κινητό', 'Για να σε πάρει τηλέφωνο ο σύμβουλος όταν ζητήσεις υπόδειξη ή καταχωρήσεις ακίνητο.'],
    [!!u.contactBy, 'Πώς και πότε να σε βρίσκουμε', 'Τηλέφωνο, μήνυμα ή email, και ποιες ώρες σε βολεύουν.'],
  ];
  const left = items.filter(([ok]) => !ok).length;
  $('ov-setup').innerHTML = `<div class="ov-setup__head"><h3>Το προφίλ σου</h3><span>${left ? `${plural(left, 'στοιχείο λείπει', 'στοιχεία λείπουν')}` : 'Έτοιμο'}</span></div>
    <ul>${items.map(([ok, t, why]) => `<li class="${ok ? 'is-ok' : ''}"><span class="ov-tick" aria-hidden="true"></span><span><b>${esc(t)}</b><small>${esc(why)}</small></span></li>`).join('')}</ul>
    <a class="btn btn--ghost" href="profile.html#pf-contact">Συμπλήρωσε το προφίλ σου</a>`;
}

// ---------- Owner: the property, how it is doing, what would help ----------

function spark(daily) {
  const max = Math.max(1, ...daily);
  const step = 120 / Math.max(1, daily.length - 1);
  const pts = daily.map((v, i) => `${(i * step).toFixed(1)},${(30 - (v / max) * 28).toFixed(1)}`);
  return `<svg class="ov-spark" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true"><path class="ov-spark__area" d="M0,32 L${pts.join(' L')} L120,32 Z"/><path class="ov-spark__line" d="M${pts.join(' L')}"/></svg>`;
}

function quality(p) {
  const q = p.quality || {};
  const items = QUALITY.map(([k, w, ok, todo]) => ({ k, w, ok: !!ok(q, p.l), todo }));
  return { score: sum(items.filter((i) => i.ok).map((i) => i.w)), missing: items.filter((i) => !i.ok).sort((a, b) => b.w - a.w) };
}

function docsMissing(p) {
  const saved = (read('rw-properties').docs || {})[p.id] || {};
  const have = Object.fromEntries(Object.entries({ ...(p.docs || {}), ...saved }).filter(([, f]) => f));
  return DOCS.filter(([k]) => !have[k]).map(([, name]) => name);
}

function activeHtml(p, agent) {
  const l = p.l;
  const has = daily(p);
  const m = has ? window_(p, 30) : null;
  const trend = m?.before ? m.views / m.before - 1 : null;
  const saves = has ? since(p.stats.saves || [], addDays(today, -30)) : null;
  const asks = has ? since(p.stats.requests || [], addDays(today, -30)) : null;
  const last30 = p.views?.last30;
  const next = (p.events || []).find((e) => e.kind === 'viewing' && e.at && e.at > today);
  const q = quality(p);
  return `<article class="ov-prop">
    <a class="ov-prop__img" href="${listingUrl(l.id)}" target="_blank" rel="noopener">${photo(l)}<span class="ov-status"><i></i>Ενεργή</span></a>
    <div class="ov-prop__body">
      <div class="ov-prop__top">
        <div>
          <div class="ov-prop__kind">${l.mode === 'rent' ? 'Ενοικίαση' : 'Πώληση'} · #${l.id}</div>
          <h3>${esc(what(l))} <span class="soft">${esc(l.area || l.muni)}</span></h3>
        </div>
        <div class="ov-prop__price"><b>${euro(l.price)}</b><span>${euro(Math.round(l.price / l.sqm))}/τ.μ.</span></div>
      </div>
      <dl class="ov-figs">
        <div class="ov-fig ov-fig--views"><dt>Προβολές, 30 ημέρες</dt>${m ? `<dd>${num(m.views)}</dd>
          <small${trend == null ? '' : ` class="${trend >= 0 ? 'is-up' : 'is-down'}"`}>${trend == null ? 'πρώτος μήνας' : `${pct(trend)} από τον προηγούμενο μήνα`}</small>${spark(m.daily)}` : `<dd>${numOr(last30)}</dd>`}</div>
        <div class="ov-fig"><dt>Στα αγαπημένα</dt><dd>${numOr(p.saves)}</dd>${saves == null ? '' : `<small>${saves ? `${num(saves)} τον τελευταίο μήνα` : 'κανένα νέο τον μήνα'}</small>`}</div>
        <div class="ov-fig"><dt>Ζητήσεις</dt><dd>${numOr(p.inquiries)}</dd>${asks == null ? '' : `<small>${asks ? `${num(asks)} τον τελευταίο μήνα` : 'καμία νέα τον μήνα'}</small>`}</div>
        <div class="ov-fig"><dt>Υποδείξεις</dt><dd>${numOr(p.viewings)}</dd>${next || known(p.viewings) ? `<small>${next ? `η επόμενη: ${esc(when(next.at).day)}${when(next.at).time ? `, ${when(next.at).time}` : ''}` : 'καμία κλεισμένη'}</small>` : ''}</div>
      </dl>
      <div class="ov-prop__foot">
        <div class="ov-meter" title="Πόσο πλήρης είναι η αγγελία: φωτογραφίες, περιγραφή, χάρτης, χαρακτηριστικά, ενεργειακή κλάση, κάτοψη, βίντεο">
          <span>Πληρότητα αγγελίας <b>${q.score}%</b></span><i style="--v:${q.score}%"></i>
        </div>
        <div class="ov-prop__actions">
          <a class="btn btn--ghost" href="stats.html">Στατιστικά</a>
          <a class="btn" href="properties.html">Διαχείριση</a>
        </div>
      </div>
      ${known(p.assignmentEnds) ? `<p class="ov-prop__agent">Ανάθεση με την ${esc(agent.name)} έως ${esc(day(p.assignmentEnds, { day: 'numeric', month: 'short', year: 'numeric' }))}.</p>` : ''}
    </div>
  </article>`;
}

function addDays(iso, n) {
  const d = new Date(iso.slice(0, 10));
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function reviewHtml(p, agent) {
  const d = p.draft;
  const rent = d.mode === 'rent';
  return `<article class="ov-prop ov-prop--review">
    <div class="ov-prop__body">
      <div class="ov-prop__top">
        <div>
          <div class="ov-prop__kind"><span class="ov-status ov-status--review"><i></i>Σε έλεγχο</span>${rent ? 'Ενοικίαση' : 'Πώληση'}</div>
          <h3>${esc(d.type)}${known(d.sqm) ? ` ${num(d.sqm)} τ.μ.` : ''} <span class="soft">${esc(d.area)}</span></h3>
        </div>
        ${known(d.price) ? `<div class="ov-prop__price"><b>${euro(d.price)}</b>${rent ? '<span>τον μήνα</span>' : ''}</div>` : ''}
      </div>
      <p class="ov-prop__next">${known(p.submitted) ? `Το έστειλες ${esc(day(p.submitted, { day: 'numeric', month: 'long' }))}. ` : ''}<b>Επόμενο βήμα:</b> ${agent ? `σε καλεί η ${esc(agent.first)}` : 'σε καλεί σύμβουλος της περιοχής'} μέσα σε μία εργάσιμη, για επίσκεψη, εκτίμηση τιμής και φωτογράφιση.</p>
      <a class="ov-link" href="properties.html">Όλα τα βήματα</a>
    </div>
  </article>`;
}

function owner(me) {
  $('ov-owner').hidden = false;
  $('ov-owner-title').textContent = me.props.length === 1 ? 'Το ακίνητό σου' : 'Τα ακίνητά σου';
  $('ov-props').innerHTML = me.props.map((p) => (p.status === 'review' ? reviewHtml(p, me.agent) : activeHtml(p, me.agent))).join('');
  thumbs($('ov-props'));

  // The few things that would help most, from the same checks as properties.html.
  const todo = [];
  const active = me.props.filter((p) => p.status === 'active');
  active.forEach((p) => {
    const tag = active.length > 1 ? `${p.l.area || p.l.muni}: ` : '';
    const docs = docsMissing(p);
    if (docs.length) todo.push({ t: `${tag}Ανέβασε τα έγγραφα που λείπουν (${docs.length} από ${DOCS.length})`, why: `${docs.join(', ')}. Με τα έγγραφα έτοιμα, η πώληση κλείνει χωρίς καθυστέρηση μόλις βρεθεί αγοραστής.` });
    quality(p).missing.slice(0, 2).forEach((i) => todo.push({ t: `${tag}${i.todo}`, why: `+${i.w}% στην πληρότητα της αγγελίας.` }));
  });
  $('ov-todo').hidden = !todo.length;
  $('ov-todo-list').innerHTML = todo.slice(0, 3).map((x) => `<li><a href="properties.html"><b>${esc(x.t)}</b><small>${esc(x.why)}</small></a></li>`).join('');

  // What happened lately, newest first: the same events as properties.html.
  const events = active.flatMap((p) => (p.events || []).map((e) => ({ ...e, tag: active.length > 1 ? `${p.l.area || p.l.muni}: ` : '' })))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  $('ov-events').hidden = !events.length || !me.agent;
  $('ov-events-list').innerHTML = events.map((e) => `<li class="ov-ev ov-ev--${e.kind}"><time datetime="${e.date}">${esc(day(e.date, { day: 'numeric', month: 'short', year: e.date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' }))}</time><span>${esc(e.tag + e.text)}</span></li>`).join('');
}

// ---------- Appointments and the agent (a person, not a bot) ----------

function now(me) {
  $('ov-now').hidden = false;
  const list = appointments(me);
  $('ov-agenda').innerHTML = list.map((x) => {
    const w = when(x.at);
    const l = x.l;
    // The start of a message to the agent, in the page's language (an attribute i18n.js can't put together).
    const say = RWI18n.lang === 'en'
      ? (x.mine ? `About the viewing of my property, ${RWI18n.t(w.day)} ${w.time}: ` : `Could we change the time of the viewing for the ${RWI18n.t(l.type).toLowerCase()} in ${RWI18n.t(l.area || l.muni)}?`)
      : (x.mine ? `Για την υπόδειξη του ακινήτου μου, ${w.day.toLowerCase()} ${w.time}: ` : `Θα μπορούσαμε να αλλάξουμε την ώρα της υπόδειξης για το ${l.type.toLowerCase()} στο ${l.area || l.muni};`);
    return `<li class="ov-appt">
      <div class="ov-appt__when${w.day === 'Σήμερα' ? ' is-today' : ''}"><b>${esc(w.day)}</b><span>${w.time}</span></div>
      <a class="ov-appt__img" href="${listingUrl(l.id)}" target="_blank" rel="noopener">${photo(l)}</a>
      <div class="ov-appt__text">
        <span class="ov-appt__tag">${x.mine ? 'Έρχονται να δουν το ακίνητό σου' : 'Πας να δεις'}</span>
        <b>${esc(what(l))}, ${esc(place(l))}</b>
        <p>${esc(x.note)}</p>
        <div class="ov-appt__actions">
          <a href="${listingUrl(l.id)}" target="_blank" rel="noopener">Το ακίνητο ↗</a>
          <button type="button" data-say="${esc(say)}">${x.mine ? 'Μήνυμα για αυτό' : 'Αλλαγή ώρας'}</button>
        </div>
      </div>
    </li>`;
  }).join('');
  thumbs($('ov-agenda'));
  $('ov-agenda').hidden = !list.length;
  $('ov-agenda-none').hidden = !!list.length;
  // An owner whose viewings we don't know (no count from the backend) gets no "none booked" box.
  if (!list.length && !me.buyer && !me.props.some((p) => known(p.viewings))) $('next').style.display = 'none';
  $('ov-agenda-none').innerHTML = me.buyer
    ? `Δεν έχεις κλείσει υπόδειξη. Από τα <a href="favorites.html">αγαπημένα σου</a> μπορείς να ζητήσεις επίσκεψη σε όποιο ακίνητο θέλεις.`
    : `Δεν υπάρχει κλεισμένη υπόδειξη για το ακίνητό σου. Μόλις κλειστεί μία, θα τη δεις εδώ με ημέρα και ώρα.`;

  const a = me.agent;
  $('agent').innerHTML = `<span class="ov-chat__avatar" aria-hidden="true">${esc(a.initials)}</span>
    <div><strong>${esc(a.name)}</strong><span>${esc(a.role)}</span></div>`;
  $('chat-input').placeholder = `Γράψε στην ${a.first}…`;
  chat(me);
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chat-input').value.trim();
    if (!text) return;
    const t = new Date();
    me.chat.forEach((m) => { m.unread = false; });
    me.chat.push({ from: 'me', at: `${today}T${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`, text, typed: true });
    $('chat-input').value = '';
    chat(me);
    RWData.send('message', { to: 'agent', text });  // shown at once; the demo sends nothing
    $('chat-sent').hidden = RWData.live;  // "in the demo the message stays on this page": the demo only
  });
}

function chat(me) {
  $('msgs').innerHTML = me.chat.length
    ? me.chat.map((m) => `<li class="ov-msg ov-msg--${m.from}${m.unread ? ' is-new' : ''}"><p${m.typed ? ' translate="no"' : ''}>${esc(m.text)}</p><time datetime="${m.at}">${esc(day(m.at))}, ${m.at.slice(11, 16)}</time></li>`).join('')
    : `<li class="ov-msgs__none">Γράψε στην ${esc(me.agent.first)} ό,τι θέλεις να ρωτήσεις.</li>`;
  $('msgs').scrollTop = $('msgs').scrollHeight;
}

// Buttons elsewhere on the page start a message instead of sending one.
// Inside the iOS app they open its chat with the words already in the box.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-say]');
  if (!b) return;
  if (window.RWApp?.post({ type: 'chat', say: b.dataset.say })) return;
  $('chat-input').value = b.dataset.say;
  $('chat').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('chat-input').focus({ preventScroll: true });
});

// ---------- Buyer: searches, favourites, requests ----------

function buyer(me) {
  $('ov-buyer').hidden = false;

  const searches = [...me.searches].sort((a, b) => b.fresh.length - a.fresh.length || b.created.localeCompare(a.created));
  $('ov-searches').innerHTML = searches.length ? searches.slice(0, 4).map((s) => {
    const show = (s.fresh.length ? s.fresh : s.all).slice(0, 3);
    return `<li><a class="ov-row" href="list.html?${esc(s.query)}">
      <span class="ov-row__thumbs">${show.map((l) => `<span>${photo(l)}</span>`).join('')}</span>
      <span class="ov-row__text"><b>${esc(s.name)}</b><small>${s.all.length ? `${plural(s.all.length, 'ακίνητο ταιριάζει', 'ακίνητα ταιριάζουν')} σήμερα` : 'Κανένα ακίνητο σήμερα'}</small></span>
      <span class="ov-row__n${s.fresh.length ? ' is-new' : ''}">${s.fresh.length ? `${num(s.fresh.length)} ${s.fresh.length === 1 ? 'νέο' : 'νέα'}` : 'τίποτα νέο'}</span>
    </a></li>`;
  }).join('') + (searches.length > 4 ? `<li class="ov-rows__more"><a class="ov-link" href="searches.html">Και ${plural(searches.length - 4, 'ακόμη αναζήτηση', 'ακόμη αναζητήσεις')}</a></li>` : '')
    : `<li class="ov-rows__none">Δεν έχεις αποθηκευμένη αναζήτηση. Στα <a href="list.html">ακίνητα</a>, βάλε τα φίλτρα σου και πάτα «Αποθήκευση αναζήτησης»: θα σου λέμε τι νέο μπαίνει.</li>`;
  thumbs($('ov-searches'));

  // Favourites: the ones that changed first (price, gone, a request in progress), then the newest.
  const inquiry = new Map(me.inquiries.map((q) => [q.id, q]));
  // A favourite with neither the listing nor what was kept of it (saved from a property outside the demo data) has nothing to show.
  const rows = me.favs.filter((f) => f.l || f.gone).map((f) => {
    const l = f.l;
    let rank = 3, tag = '<span class="ov-row__n">χωρίς αλλαγή</span>';
    if (!l) { rank = 1; tag = '<span class="ov-row__n is-gone">δεν είναι πια διαθέσιμο</span>'; }
    else if (!l.ask && l.price !== f.savedPrice) {
      const ch = l.price / f.savedPrice - 1;
      rank = ch < 0 ? 0 : 2;
      tag = `<span class="ov-row__n ${ch < 0 ? 'is-good' : 'is-up'}">${pct(ch)} <s>${euro(f.savedPrice)}</s></span>`;
    } else if (inquiry.get(f.id)) { rank = 2; tag = `<span class="ov-row__n is-step">${esc(inquiry.get(f.id).kind)}</span>`; }
    return { f, l, rank, tag };
  }).sort((a, b) => a.rank - b.rank || b.f.saved.localeCompare(a.f.saved));
  const changed = rows.filter((r) => r.rank < 3).length;
  $('ov-favs-title').textContent = changed ? 'Τι άλλαξε στα αγαπημένα' : 'Τα αγαπημένα σου';
  $('ov-favs').innerHTML = rows.length ? rows.slice(0, 4).map(({ f, l, tag }) => {
    const g = l || f.gone;
    return `<li><a class="ov-row" href="${l ? listingUrl(l.id) : 'favorites.html'}"${l ? ' target="_blank" rel="noopener"' : ''}>
      <span class="ov-row__thumbs ov-row__thumbs--one"><span>${l ? photo(l) : ''}</span></span>
      <span class="ov-row__text"><b>${esc(what(g))}, ${esc(place(g))}</b><small>${l ? (l.ask ? 'Τιμή κατόπιν αιτήματος' : `${euro(l.price)}${l.mode === 'rent' ? ' τον μήνα' : ''}`) : `Αποθηκεύτηκε ${esc(day(f.saved))}`}</small></span>
      ${tag}
    </a></li>`;
  }).join('') + (rows.length > 4 ? `<li class="ov-rows__more"><a class="ov-link" href="favorites.html">Και ${plural(rows.length - 4, 'ακόμη αγαπημένο', 'ακόμη αγαπημένα')}, με σύγκριση και χάρτη</a></li>` : '')
    : `<li class="ov-rows__none">Δεν έχεις αγαπημένα. Πάτα την καρδιά σε ένα ακίνητο και θα βλέπεις εδώ αν αλλάξει η τιμή του.</li>`;
  thumbs($('ov-favs'));

  inquiries(me);
}

const STEPS = ['Στάλθηκε', 'Απάντησε η σύμβουλος', 'Υπόδειξη', 'Προσφορά'];

function inquiries(me) {
  $('inq').hidden = !me.inquiries.length;
  $('inq-list').innerHTML = me.inquiries.map((q) => {
    const l = byId.get(q.id);
    return `<li class="ov-inq">
      <a class="ov-inq__img" href="${listingUrl(l.id)}" target="_blank" rel="noopener">${photo(l)}</a>
      <div class="ov-inq__body">
        <div class="ov-inq__top"><span>${esc(q.kind)} · ${esc(day(q.date))}</span><b>${esc(what(l))}, ${esc(place(l))}</b></div>
        <p>${esc(q.note)}</p>
        <ol class="ov-steps" aria-label="Πρόοδος">${STEPS.map((s, i) => `<li class="${i < q.step ? 'is-done' : i === q.step ? 'is-now' : ''}"${i === q.step ? ' aria-current="step"' : ''}>${s}</li>`).join('')}</ol>
        <p class="ov-steps__now" aria-hidden="true"><span>${STEPS[q.step]}</span> · ${q.step + 1}/${STEPS.length}</p>
        <button class="ov-inq__ask" type="button" data-say="${esc(RWI18n.lang === 'en' ? `Any news on the ${RWI18n.t(l.type).toLowerCase()} in ${RWI18n.t(l.area || l.muni)} (ref. ${l.id})?` : `Υπάρχει νέα για το ${l.type.toLowerCase()} στο ${l.area || l.muni} (κωδ. ${l.id});`)}">Ρώτα την ${esc(me.agent.first)}</button>
      </div>
    </li>`;
  }).join('');
  thumbs($('inq-list'));
}

// ---------- Suggestions: the user's areas, price band and size; for a new account, the newest homes ----------

function suggested(me) {
  const exclude = new Set([...me.favs.map((f) => f.id), ...me.searches.flatMap((s) => s.fresh.map((l) => l.id))]);
  const areas = new Map();
  const add = (muni, pref, price, bed, cap) => {
    const k = `${muni}|${pref}`;
    if (!areas.has(k)) areas.set(k, { muni, prices: [], beds: [], favs: 0, cap: Infinity });
    const a = areas.get(k);
    if (price) a.prices.push(price);
    if (bed) a.beds.push(bed);
    if (cap) a.cap = Math.min(a.cap, cap); else a.favs += 1;
  };
  me.favs.filter((f) => f.l && isHome(f.l) && !f.l.ask).forEach((f) => add(f.l.muni, f.l.pref, f.l.price, f.l.bed));
  me.searches.filter((s) => s.muni).forEach((s) => add(s.muni, s.pref, s.max * 0.85, s.bed, s.max));
  const out = [];
  for (const l of listings) {
    if (!isHome(l) || l.ask || exclude.has(l.id)) continue;
    const a = areas.get(`${l.muni}|${l.pref}`);
    if (!a || !a.prices.length) continue;
    const lo = Math.min(...a.prices) * 0.8;
    const hi = Math.min(Math.max(...a.prices) * 1.15, a.cap);
    const beds = a.beds.length ? Math.min(...a.beds) : 0;
    if (l.price < lo || l.price > hi || (beds && l.bed < beds)) continue;
    const why = a.favs ? `Στον Δήμο ${l.muni}, όπως ${a.favs === 1 ? 'ένα από τα αγαπημένα σου' : `${a.favs} από τα αγαπημένα σου`}` : `Ταιριάζει στην αναζήτησή σου στον Δήμο ${l.muni}`;
    out.push({ l, score: a.favs, why: `${why}, μέσα στο εύρος τιμής σου (${euro(Math.round(lo / 1000) * 1000)} – ${euro(Math.round(hi / 1000) * 1000)}).` });
  }
  // Best first, taking turns between areas so one area does not fill the row.
  const byArea = new Map();
  out.sort((a, b) => b.score - a.score || b.l.id - a.l.id).forEach((x) => { const k = x.l.muni; byArea.set(k, [...(byArea.get(k) || []), x]); });
  const queues = [...byArea.values()];
  const pick = [];
  while (pick.length < 4 && queues.some((q) => q.length)) queues.forEach((q) => { if (q.length && pick.length < 4) pick.push(q.shift()); });
  return pick;
}

function cardHtml(l, why) {
  return `<a class="ov-card" href="${listingUrl(l.id)}" target="_blank" rel="noopener">
    <span class="ov-card__img">${photo(l)}</span>
    <b>${l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price)}${l.mode === 'rent' ? ' <small>τον μήνα</small>' : ''}</b>
    <span class="ov-card__what">${esc(what(l))}${l.bed > 0 ? ` · ${l.bed} υπν.` : ''}</span>
    <span class="ov-card__where">${esc(place(l))}</span>
    ${why ? `<span class="ov-card__why">${why}</span>` : ''}
  </a>`;
}

const PREF_KEY = 'rw-me-suggestions';
const suggOn = () => { try { return localStorage.getItem(PREF_KEY) !== 'off'; } catch { return true; } };

function suggestions(me) {
  if (me.role === 'owner') { $('sugg').hidden = true; return; }
  if (me.role === 'new') {
    // Nothing to go on yet: the newest homes for sale, with the way to make this list personal.
    $('ov-buyer').hidden = false;
    $('searches').closest('.ov-grid').hidden = true;
    $('sugg-title').textContent = 'Μόλις μπήκαν στο ReWize';
    $('sugg').querySelector('.ov-sec__head p').textContent = 'Οι νεότερες κατοικίες προς πώληση.';
    $('sugg').querySelector('.pn-switch').hidden = true;
    $('sugg').querySelector('.ov-explain').textContent = 'Μόλις αποθηκεύσεις ένα αγαπημένο ή μια αναζήτηση, εδώ θα βλέπεις προτάσεις για σένα, με το γιατί της καθεμιάς.';
    const newest = listings.filter((l) => isHome(l) && !l.ask).sort((a, b) => b.id - a.id).slice(0, 4);
    $('sugg-rail').innerHTML = newest.map((l) => cardHtml(l, '')).join('') + `<a class="ov-card ov-card--more" href="list.html"><span>Όλα τα ακίνητα</span><b>${num(listings.length)}</b></a>`;
    thumbs($('sugg-rail'));
    return;
  }
  const list = suggested(me);
  $('sugg').hidden = !list.length;
  $('sugg-rail').innerHTML = list.map((s) => cardHtml(s.l, `<b>Γιατί:</b> ${esc(s.why)}`)).join('');
  thumbs($('sugg-rail'));
  const show = (on) => { $('sugg-toggle').checked = on; $('sugg-rail').hidden = !on; $('sugg-off').hidden = on; };
  show(suggOn());
  $('sugg-toggle').addEventListener('change', (e) => {
    try { localStorage.setItem(PREF_KEY, e.target.checked ? 'on' : 'off'); } catch { /* private window */ }
    show(e.target.checked);
  });
}

// ---------- On to the site: where to go next, and what to read ----------

const ICON = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  chart: '<path d="M4 19 9.5 12l4 3.5L20 7"/><path d="M15 7h5v5"/>',
  plus: '<path d="m3 11 9-7.5 9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M12 11.5v5M9.5 14h5"/>',
  hand: '<path d="M4 20h16"/><path d="M6 20v-8l6-5 6 5v8"/><path d="M10 20v-5h4v5"/>',
  map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
};

// The user's area, if the site has a page for it: the one most of their favourites are in.
function areaPage(me, areas) {
  const names = new Map(areas.map((a) => [a.name, a]));
  const count = new Map();
  me.favs.filter((f) => f.l).forEach((f) => [f.l.area, f.l.muni.replace(/ς$/, '')].forEach((n) => { if (names.has(n)) count.set(n, (count.get(n) || 0) + 1); }));
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best ? names.get(best[0]) : null;
}

function site(me, articles, areas) {
  const tiles = [];
  if (me.buyer) {
    const s = [...me.searches].sort((a, b) => b.fresh.length - a.fresh.length || b.created.localeCompare(a.created))[0];
    tiles.push(s ? ['search', 'Συνέχισε την αναζήτηση', `${s.name}: ${plural(s.all.length, 'ακίνητο', 'ακίνητα')}`, `list.html?${s.query}`]
      : ['search', 'Ακίνητα', 'Όλα τα ακίνητα προς πώληση και ενοικίαση', 'list.html']);
    const a = areaPage(me, areas);
    if (a) tiles.push(['pin', `Η περιοχή: ${a.name}`, 'Γειτονιές, τιμές και ακίνητα της περιοχής', `area.html?a=${a.slug}`]);
  }
  if (me.role === 'new') {
    tiles.push(['search', 'Όλα τα ακίνητα', `${num(listings.length)} ακίνητα σε όλη την Ελλάδα`, 'list.html']);
    tiles.push(['map', 'Περιοχές', 'Γνώρισε τις περιοχές πριν διαλέξεις', 'areas.html']);
  }
  tiles.push(['chart', me.props.length ? 'Πόσο αξίζει σήμερα' : 'Τιμές ακινήτων', me.props.length ? 'Οι τιμές ανά τ.μ. σε κάθε περιοχή' : 'Πόσο κοστίζει το τ.μ. σε κάθε περιοχή', 'prices.html']);
  if (me.props.length) {
    tiles.push(['plus', 'Καταχώρηση άλλου ακινήτου', 'Για πώληση ή ενοικίαση, με σύμβουλο της περιοχής', 'list-property.html']);
    if (me.role === 'owner') tiles.push(['hand', 'Πώς πουλάμε', 'Τι κάνει η ReWize για να βρεθεί αγοραστής', 'sell.html']);
  }
  if (me.role === 'new') tiles.push(['book', 'Οδηγοί', 'Αγορά, ενοικίαση, πώληση: τι να ξέρεις', 'blog.html']);
  $('ov-go').innerHTML = tiles.slice(0, 4).map(([icon, t, s, href]) => `<a class="ov-go__tile" href="${esc(href)}">
    <span class="ov-go__icon"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg></span>
    <span><b>${esc(t)}</b><small>${esc(s)}</small></span></a>`).join('');

  // Articles: a guide for the kind of user, then the newest of their category.
  const rents = me.searches.some((s) => s.f.mode === 'rent');
  const wants = me.role === 'owner' ? READS.owner
    : me.role === 'both' ? [READS.owner[0], ...READS.buyer]
      : me.role === 'new' ? [READS.buyer[0], READS.owner[0], ...READS.renter]
        : [...(rents ? READS.renter : []), ...READS.buyer];
  const cats = me.role === 'owner' ? ['idioktitis'] : me.role === 'buyer' ? ['agorastis'] : ['agorastis', 'idioktitis'];
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const picked = [...new Set([...wants.map((s) => bySlug.get(s)).filter(Boolean),
    ...articles.filter((a) => cats.includes(a.cat)).sort((a, b) => b.date.localeCompare(a.date)),
    ...articles])].slice(0, 3);
  $('ov-reads-all').href = cats.length === 1 ? `blog.html?cat=${cats[0]}` : 'blog.html';
  $('ov-reads').innerHTML = picked.map((a) => `<a class="ov-read" href="article.html?a=${encodeURIComponent(a.slug)}">
    <span class="ov-read__img">${a.img ? `<img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy">` : ''}</span>
    <span><b>${esc(a.title)}</b><small>${num(a.read)}′ ανάγνωση</small></span></a>`).join('');
  $('ov-reads').closest('.ov-reads').hidden = !picked.length;
}
