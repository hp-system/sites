// Blog (blog.html): every Greek article of rewize.com (data/blog.json), newest first. Categories and a
// search narrow the list (both kept in the URL, ?cat=…&q=…). Pages of 12 as on rewize.com
// (/blog/ola-ta-arthra?page=N): "more" appends the next page and moves the address to it, and numbered links
// below let a crawler reach every page. A card opens the article (article.html).

(function blog() {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = (n) => Number(n).toLocaleString('el-GR');
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');
  const date = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
  const PAGE = 12;
  const LEAD = 3;  // the newest three, set apart on the unfiltered view

  let cats = {};
  let articles = [];
  let shown = 0;
  let list = [];
  const params = RWRoute.params();
  const state = { cat: params.get('cat') || '', q: params.get('q') || '', page: Math.max(1, parseInt(params.get('page'), 10) || 1) };
  let pages = 1;
  let leadShown = [];

  const url = (a) => `article.html?a=${encodeURIComponent(a.slug)}`;
  const meta = (a) => `<span class="bl-meta"><time datetime="${a.date}">${esc(date(a.date))}</time>${a.read ? ` · ${a.read}' ανάγνωση` : ''}</span>`;

  function card(a, big = false) {
    return `<a class="bl-card${big ? ' bl-card--big' : ''}" href="${esc(url(a))}">
      <span class="bl-card__img"><img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy"></span>
      <span class="bl-card__body">
        <span class="bl-tag">${esc(cats[a.cat] || a.cat)}</span>
        <${big ? 'h2' : 'h3'} class="bl-card__title">${esc(a.title)}</${big ? 'h2' : 'h3'}>
        <span class="bl-card__desc">${esc(a.desc)}</span>
        ${meta(a)}
      </span>
    </a>`;
  }

  function matching() {
    const q = norm(state.q.trim());
    const words = q.split(/\s+/).filter(Boolean);
    return articles.filter((a) => (!state.cat || a.cat === state.cat)
      && words.every((w) => norm(`${a.title} ${a.desc} ${cats[a.cat] || ''}`).includes(w)));
  }

  function renderCats() {
    const counts = {};
    articles.forEach((a) => { counts[a.cat] = (counts[a.cat] || 0) + 1; });
    const order = Object.keys(cats).filter((c) => counts[c]).sort((a, b) => counts[b] - counts[a]);
    $('bl-cats').innerHTML = [['', 'Όλα', articles.length], ...order.map((c) => [c, cats[c], counts[c]])]
      .map(([c, t, n]) => `<button type="button" class="bl-cat" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(t)} <small>${num(n)}</small></button>`).join('');
  }

  function render() {
    list = matching();
    const total = list.length;
    const plain = !state.cat && !state.q.trim();
    // The newest three, set apart, on page 1 of the unfiltered view; pages 2… go on from the 4th.
    const skip = plain ? Math.min(LEAD, list.length) : 0;
    pages = Math.max(1, Math.ceil((list.length - skip) / PAGE));
    state.page = Math.min(state.page, pages);
    const lead = state.page === 1 ? list.slice(0, skip) : [];
    leadShown = lead;
    $('bl-lead').hidden = !lead.length;
    $('bl-lead').innerHTML = lead.length ? `${card(lead[0], true)}<div class="bl-lead__side">${lead.slice(1).map((a) => card(a)).join('')}</div>` : '';
    list = list.slice(skip);
    $('bl-grid').innerHTML = '';
    shown = (state.page - 1) * PAGE;
    more();
    $('bl-list-title').textContent = plain ? 'Όλα τα άρθρα' : state.cat ? cats[state.cat] : 'Αποτελέσματα';
    $('bl-count').textContent = state.q.trim()
      ? `${num(total)} ${total === 1 ? 'άρθρο' : 'άρθρα'} για «${state.q.trim()}»${state.cat ? ` στην κατηγορία ${cats[state.cat]}` : ''}`
      : `${num(total)} ${total === 1 ? 'άρθρο' : 'άρθρα'}`;
    $('bl-empty').hidden = total > 0;
    document.querySelectorAll('.bl-cat').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat)));
    head();
    sync();
  }

  // The address and the head follow the page shown last.
  function sync() {
    const p = new URLSearchParams();
    if (state.cat) p.set('cat', state.cat);
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.page > 1) p.set('page', state.page);
    RWRoute.setParams(p, { hash: false });
    seo();
    // Numbered pages for a crawler; a search inside the blog is not a page, it has "more" only.
    const href = (n) => `blog.html?${new URLSearchParams([...(state.cat ? [['cat', state.cat]] : []), ...(n > 1 ? [['page', n]] : [])])}`.replace(/\?$/, '');
    $('bl-pager').innerHTML = !state.q.trim() && window.RWSeo ? RWSeo.pager(state.page, pages, href) : '';
    // The page's articles (page 1 with the three set apart), the ones its canonical shows.
    const en = RWI18n.lang === 'en';
    const onPage = [...(state.page === 1 ? leadShown : []), ...list.slice((state.page - 1) * PAGE, state.page * PAGE)];
    window.RWSeo?.items(state.q.trim() ? [] : onPage.map((a) => `${en ? '/en' : ''}/blog/${a.cat}/${a.slug}`));
  }

  // Each category its own H1, description and intro with links to its key guides (docs/SEO-AUDIT-2026-12.md O6, P3 18).
  const COPY = {
    agorastis: {
      el: ['Οδηγοί για αγοραστές <span class="soft">και ενοικιαστές</span>', 'Πώς αγοράζεις ή νοικιάζεις σπίτι στην Ελλάδα: κόστος και φόροι αγοράς, δάνειο, έλεγχοι πριν υπογράψεις, αυξήσεις ενοικίου και λήξη μίσθωσης.', 'Εδώ βρίσκεις βήμα βήμα ό,τι χρειάζεσαι για να αγοράσεις ή να νοικιάσεις σπίτι στην Ελλάδα. Ξεκίνα από τον <a href="article.html?a=agora-spitiou-ellada-odigos-2026">πλήρη οδηγό αγοράς σπιτιού</a> και δες <a href="article.html?a=poso-kostizei-agora-spitiou-ellada-2026">πόσο κοστίζει η αγορά</a> με τους φόρους και τα έξοδά της, πριν μιλήσεις με την τράπεζα για δάνειο. Πριν υπογράψεις, μάθε <a href="article.html?a=elegxos-akinitou-prin-tin-agora">τι ελέγχεται στο ακίνητο</a>: τίτλοι, Κτηματολόγιο, άδειες. Αν νοικιάζεις, θα βρεις τι ισχύει για τις <a href="article.html?a=afxiseis-enoikion-2026-ti-epitrepetai">αυξήσεις ενοικίου</a>, τη λήξη της μίσθωσης και τη φοιτητική στέγη σε Αθήνα και Θεσσαλονίκη. Όταν είσαι έτοιμος, δες τα <a href="list.html">ακίνητα προς πώληση και ενοικίαση</a>.'],
      en: ['Guides for buyers <span class="soft">and tenants</span>', 'How to buy or rent a home in Greece: purchase costs and taxes, mortgages, checks before you sign, rent increases and the end of a lease.', 'Step by step, what you need to buy or rent a home in Greece. Start with <a href="article.html?a=buying-property-in-greece-as-a-foreign-national-2025">buying property as a foreign national</a> and the <a href="article.html?a=legal-considerations-in-real-estate-in-greece">legal checks before you sign</a>, then compare areas with <a href="article.html?a=factors-when-choosing-a-real-estate-location">what to weigh when choosing a location</a>. You will also find guides to investing and financing in Greece, tax incentives for investors and retirees, luxury homes, the most affordable and most expensive areas of Thessaloniki, and <a href="article.html?a=how-to-find-student-apartment-athens-thessaloniki">student housing in Athens and Thessaloniki</a>. When you are ready, browse the <a href="list.html">homes for sale and rent</a>.'],
    },
    idioktitis: {
      el: ['Οδηγοί για ιδιοκτήτες <span class="soft">ακινήτων</span>', 'Ό,τι χρειάζεσαι ως ιδιοκτήτης ακινήτου: ΚΑΕΚ, ΜΙΔΑ, φάκελος ακινήτου, άδειες και αυθαίρετα, βραχυχρόνια μίσθωση και προγράμματα ανακαίνισης.', 'Ως ιδιοκτήτης ακινήτου έχεις υποχρεώσεις που αλλάζουν συχνά· εδώ τις βρίσκεις σε απλά λόγια. Μάθε <a href="article.html?a=kaek-akinitou-ti-einai-pos-to-vriskeis">τι είναι το ΚΑΕΚ και πώς το βρίσκεις</a>, τι δηλώνεις στο <a href="article.html?a=mida-aade-odigos-idioktites-akineton">ΜΙΔΑ της ΑΑΔΕ</a> και πώς οργανώνεις τον <a href="article.html?a=fakelos-akitinou-organosi-epityxia">φάκελο του ακινήτου</a> πριν το πουλήσεις ή το νοικιάσεις. Θα βρεις ακόμα λύσεις για ληγμένες οικοδομικές άδειες, τους κανόνες για τη βραχυχρόνια μίσθωση και το ΑΜΑ, τον νέο φόρο ΜΑΤΑ, την αλλαγή χρήσης κτιρίων και τα προγράμματα επιδότησης για ανακαίνιση. Αν σκέφτεσαι να πουλήσεις, δες <a href="sell.html">πώς πουλάς με τη ReWize</a>.'],
      en: ['Guides for property <span class="soft">owners</span>', 'What you need as a property owner in Greece: KAEK, MIDA, the property file, permits and unlicensed works, short-term lets and renovation grants.', 'As a property owner in Greece you have duties that change often; here they are in plain words. Learn how to put together <a href="article.html?a=property-file-organization-success">the property file</a> before you sell or rent, and the <a href="article.html?a=greece-2025-ama-rules-for-short-term-rentals-complete-owner’s-guide">rules for short-term rentals and the AMA number</a> that every short-term let needs. The Greek guides also cover the KAEK number, the MIDA register, expired building permits, the new MATA tax and renovation grants. If you are thinking of selling your home, see <a href="sell.html">how you sell with ReWize</a>.'],
    },
    mesitis: {
      el: ['Άρθρα για μεσίτες <span class="soft">ακινήτων</span>', 'Για τον μεσίτη ακινήτων: πώς ξεκινάς και μεγαλώνεις, εργαλεία και CRM, ΠΕΑ στις αγγελίες, η αγορά το 2026 και πώς δουλεύει το δίκτυο της ReWize.', 'Άρθρα για μεσίτες που θέλουν να ξεκινήσουν ή να μεγαλώσουν τη δουλειά τους. Δες <a href="article.html?a=poso-kostizei-na-anoixeis-mesitiko-grafeio-ellada">πόσο κοστίζει να ανοίξεις μεσιτικό γραφείο</a>, <a href="article.html?a=pea-aggelies-akiniton-mesites">τι ισχύει για το ΠΕΑ στις αγγελίες</a> και <a href="article.html?a=tehnologika-ergaleia-gia-mesiti-2026">ποια τεχνολογικά εργαλεία</a> και CRM χρειάζεσαι το 2026. Θα βρεις συμβουλές για νέους μεσίτες που ξεκινούν, τι σημαίνει για σένα η αύξηση των ξένων αγοραστών, πώς αλλάζει η τεχνητή νοημοσύνη τη δουλειά και πώς δουλεύει το δίκτυο της ReWize για ανεξάρτητους μεσίτες. Αν θέλεις να συνεργαστούμε, δες <a href="https://agents.rewize.com">τη σελίδα για μεσίτες</a>.'],
      en: ['Articles for real estate <span class="soft">agents</span>', 'For real estate agents: how to start and grow, tools and CRM, energy certificates in listings, the 2026 market and how the ReWize network works.', 'Articles for agents who want to start or grow their business. Read about <a href="article.html?a=tech-tools-real-estate-agent">the tech tools every agent should use</a>, <a href="article.html?a=real-estate:-maximising-your-crm-system">getting the most from your CRM</a> and <a href="article.html?a=ai-real-estate-shift-lifestyle-tech">how AI is changing real estate</a>. You will also find tips for agents who are starting out, ideas for a better year in the business, and how the ReWize network works for independent agents, with <a href="article.html?a=80-commission-110-support">80% commission and full support</a>. If you want to work with us, see <a href="https://agents.rewize.com">the page for agents</a>.'],
    },
    'business-news': {
      el: ['Ειδήσεις της αγοράς <span class="soft">ακινήτων</span>', 'Τι γίνεται στην αγορά ακινήτων στην Ελλάδα: τιμές και ενοίκια, νέοι νόμοι και φόροι, Σπίτι μου, Airbnb, ξένοι επενδυτές, Αθήνα και Θεσσαλονίκη.', 'Τα νέα της αγοράς ακινήτων στην Ελλάδα. Δες <a href="article.html?a=times-akineton-2026-perioches-anodos-agora-katoikias">ποιες περιοχές ανεβαίνουν πιο γρήγορα</a> και πώς κινούνται τιμές, ενοίκια και συναλλαγές το 2026, στην Αθήνα, στη Θεσσαλονίκη και στα νησιά. Θα βρεις τα στεγαστικά προγράμματα όπως το <a href="article.html?a=spiti-mou-3-pote-anoigei-dikaiouxoi-proypotheseis">Σπίτι μου 3</a>, τους νέους κανόνες για <a href="article.html?a=neos-nomos-airbnb-2026-forologia-periorismi-ypohrewseis-idioktyton">Airbnb και βραχυχρόνια μίσθωση</a>, τον νέο οικοδομικό κανονισμό, τον φόρο μεταβίβασης για αγοραστές από τρίτες χώρες και τις επενδύσεις από το εξωτερικό. Για τις τιμές ανά περιοχή σήμερα, δες τις <a href="prices.html">τιμές ακινήτων</a>.'],
      en: ['Property market <span class="soft">news</span>', 'What is happening in the Greek property market: prices and rents, new laws and taxes, Spiti mou, Airbnb, foreign investors, Athens and Thessaloniki.', 'News from the Greek property market. See <a href="article.html?a=2025-greece-real-estate-top-cities">which cities stand out</a> and how prices, rents and sales are moving in Athens, Thessaloniki and the islands. You will find the <a href="article.html?a=greece-15-property-transfer-tax-non-eu-buyers">15% transfer tax for non-EU buyers</a>, the new <a href="article.html?a=airbnb-tax-rules-short-term-rentals-greece-2025">tax rules for Airbnb and short-term rentals</a>, the unified property registry, the new building regulation, commercial property investment and housing programmes such as Spiti mou II. For today\'s prices by area, see <a href="prices.html">property prices</a>.'],
    },
    'golden-visa': {
      el: ['Golden Visa <span class="soft">στην Ελλάδα</span>', 'Η Golden Visa στην Ελλάδα: όρια επένδυσης ανά περιοχή, ποιος τη δικαιούται και ποια ακίνητα πληρούν τους όρους.'],
      en: ['Golden Visa <span class="soft">in Greece</span>', 'The Golden Visa in Greece: investment thresholds by area, who qualifies and which properties meet the rules.'],
    },
    'spiti-mou-2': {
      el: ['Το πρόγραμμα <span class="soft">«Σπίτι μου 2»</span>', 'Το πρόγραμμα «Σπίτι μου 2»: ποιος δικαιούται το δάνειο και πώς κάνεις την αίτηση.'],
      en: ['The Spiti mou 2 <span class="soft">programme</span>', 'The Spiti mou 2 programme: who qualifies for the loan and how to apply.'],
    },
  };
  const H1 = $('bl-title').innerHTML;
  const INTRO = $('bl-intro').innerHTML;
  const DESC = document.querySelector('meta[name="description"]')?.content || '';
  const copyOf = (cat) => COPY[EL_CAT[cat] || cat]?.[RWI18n.lang === 'en' ? 'en' : 'el'];
  function head() {
    const c = state.cat && copyOf(state.cat);
    const h1 = c ? c[0] : H1;
    if ($('bl-title').innerHTML !== h1) $('bl-title').innerHTML = h1;
    const intro = c ? c[2] || c[1] : INTRO;  // the longer intro on the page (O6, P3 18); the short one is the description
    if ($('bl-intro').innerHTML !== intro) $('bl-intro').innerHTML = intro;
    const d = document.querySelector('meta[name="description"]');
    if (d) d.content = c ? c[1] : DESC;
  }

  // Each category is a page of its own on rewize.com (/blog/agorastis, /en/blog/buyers): its own canonical,
  // title and breadcrumbs, indexed when it has 3 articles or more. A search inside the blog is not a page.
  const TITLE = document.title;
  const EN_CAT = { agorastis: 'buyers', mesitis: 'agent', idioktitis: 'owner' };
  const EL_CAT = Object.fromEntries(Object.entries(EN_CAT).map(([el, en]) => [en, el]));
  function seo() {
    // The visible trail matches the BreadcrumbList: a category is a page under the blog.
    $('bl-crumbs').innerHTML = `<li><a href="mix.html">Αρχική</a></li>${state.cat
      ? `<li><a href="blog.html">Blog</a></li><li><span aria-current="page">${esc(cats[state.cat])}</span></li>`
      : '<li><span aria-current="page">Blog</span></li>'}`;
    if (!window.RWSeo) return;
    const en = RWI18n.lang === 'en';
    const all = ['/blog/ola-ta-arthra', '/en/blog/all-news'];
    const pg = state.page > 1 ? `?page=${state.page}` : '';
    const nth = state.page > 1 ? ` · σελίδα ${state.page}` : '';
    if (!state.cat) {
      document.title = TITLE + nth;
      RWSeo.set({ el: all[0] + pg, en: all[1] + pg, noindex: !!state.q.trim(), crumbs: [['Αρχική', '/'], ['Blog', en ? all[1] : all[0]]] });
      return;
    }
    const elCat = EL_CAT[state.cat] || state.cat;
    const paths = [`/blog/${elCat}`, `/en/blog/${EN_CAT[elCat] || elCat}`];
    const n = articles.filter((a) => a.cat === state.cat).length;
    const c = copyOf(state.cat);
    const name = c ? c[0].replace(/<[^>]+>/g, '') : cats[state.cat];
    document.title = `${name} | ReWize Blog${nth}`;
    RWSeo.set({
      el: paths[0] + pg, en: paths[1] + pg, noindex: n < 3 || !!state.q.trim(),
      crumbs: [['Αρχική', '/'], ['Blog', en ? all[1] : all[0]], [cats[state.cat], en ? paths[1] : paths[0]]],
    });
  }

  function more() {
    const next = list.slice(shown, shown + PAGE);
    $('bl-grid').insertAdjacentHTML('beforeend', next.map((a) => card(a)).join(''));
    shown += next.length;
    state.page = Math.max(1, Math.ceil(shown / PAGE));
    const left = list.length - shown;
    $('bl-more').hidden = left <= 0;
    $('bl-more').textContent = `Περισσότερα άρθρα (${num(left)})`;
  }

  $('bl-cats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    state.page = 1;
    render();
  });
  let t;
  $('bl-q').value = state.q;
  $('bl-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = $('bl-q').value; state.page = 1; render(); }, 150); });
  $('bl-more').addEventListener('click', () => { more(); sync(); });
  $('bl-reset').addEventListener('click', () => { state.cat = ''; state.q = ''; state.page = 1; $('bl-q').value = ''; render(); });

  fetch(RWI18n.data('blog.json')).then((r) => r.json()).then((d) => {
    cats = d.cats;
    articles = d.articles;
    if (state.cat && !cats[state.cat]) state.cat = '';
    renderCats();
    render();
  }).catch(() => { $('bl-count').textContent = 'Τα άρθρα δεν φορτώθηκαν.'; });

  // The guides by topic, each a page of its own (guide.html).
  fetch('data/guides.json').then((r) => r.json()).then((g) => {
    const en = RWI18n.lang === 'en';
    $('bl-guides').innerHTML = g.guides.map((x) => `<li><a href="guide.html?g=${encodeURIComponent(x.slug)}"><strong>${esc(x[en ? 'en' : 'el'].name)}</strong><span>${esc(x[en ? 'en' : 'el'].desc)}</span></a></li>`).join('');
    document.querySelector('.bl-guides').hidden = false;
  }).catch(() => {});

  // The way into the listings carries their number.
  fetch('data/listings.json').then((r) => r.json()).then((d) => { $('bl-cta-n').textContent = `Δες ${num(d.listings.length)} ακίνητα`; }).catch(() => {});
})();
