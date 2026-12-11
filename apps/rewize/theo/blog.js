// Blog (blog.html): every Greek article of rewize.com (data/blog.json), newest first. Categories and a
// search narrow the list (both kept in the URL, ?cat=…&q=…); "more" replaces numbered pages. A card
// opens the article (article.html).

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
  const params = new URLSearchParams(location.search);
  const state = { cat: params.get('cat') || '', q: params.get('q') || '' };

  const url = (a) => `article.html?a=${encodeURIComponent(a.slug)}`;
  const meta = (a) => `<span class="bl-meta"><time datetime="${a.date}">${esc(date(a.date))}</time>${a.read ? ` · ${a.read}' ανάγνωση` : ''}</span>`;

  function card(a, big = false) {
    return `<a class="bl-card${big ? ' bl-card--big' : ''}" href="${esc(url(a))}">
      <span class="bl-card__img"><img src="${esc(a.img)}" alt="" loading="lazy"></span>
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
    const plain = !state.cat && !state.q.trim();
    const lead = plain ? list.slice(0, LEAD) : [];
    $('bl-lead').hidden = !lead.length;
    $('bl-lead').innerHTML = lead.length ? `${card(lead[0], true)}<div class="bl-lead__side">${lead.slice(1).map((a) => card(a)).join('')}</div>` : '';
    list = list.slice(lead.length);
    $('bl-grid').innerHTML = '';
    shown = 0;
    more();
    const total = list.length + lead.length;
    $('bl-list-title').textContent = plain ? 'Όλα τα άρθρα' : state.cat ? cats[state.cat] : 'Αποτελέσματα';
    $('bl-count').textContent = state.q.trim()
      ? `${num(total)} ${total === 1 ? 'άρθρο' : 'άρθρα'} για «${state.q.trim()}»${state.cat ? ` στην κατηγορία ${cats[state.cat]}` : ''}`
      : `${num(total)} ${total === 1 ? 'άρθρο' : 'άρθρα'}`;
    $('bl-empty').hidden = total > 0;
    document.querySelectorAll('.bl-cat').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat)));
    const p = new URLSearchParams();
    if (state.cat) p.set('cat', state.cat);
    if (state.q.trim()) p.set('q', state.q.trim());
    history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
    seo();
  }

  // Each category is a page of its own on rewize.com (/blog/agorastis, /en/blog/buyers): its own canonical,
  // title and breadcrumbs, indexed when it has 3 articles or more. A search inside the blog is not a page.
  const TITLE = document.title;
  const EN_CAT = { agorastis: 'buyers', mesitis: 'agent', idioktitis: 'owner' };
  const EL_CAT = Object.fromEntries(Object.entries(EN_CAT).map(([el, en]) => [en, el]));
  function seo() {
    if (!window.RWSeo) return;
    const en = RWI18n.lang === 'en';
    const all = ['/blog/ola-ta-arthra', '/en/blog/all-news'];
    if (!state.cat) {
      document.title = TITLE;
      RWSeo.set({ el: all[0], en: all[1], noindex: !!state.q.trim(), crumbs: [['Αρχική', '/'], ['Blog', en ? all[1] : all[0]]] });
      return;
    }
    const elCat = EL_CAT[state.cat] || state.cat;
    const paths = [`/blog/${elCat}`, `/en/blog/${EN_CAT[elCat] || elCat}`];
    const n = articles.filter((a) => a.cat === state.cat).length;
    document.title = en ? `${cats[state.cat]}: guides and news | ReWize Blog` : `${cats[state.cat]}: οδηγοί και άρθρα | ReWize Blog`;
    RWSeo.set({
      el: paths[0], en: paths[1], noindex: n < 3 || !!state.q.trim(),
      crumbs: [['Αρχική', '/'], ['Blog', en ? all[1] : all[0]], [cats[state.cat], en ? paths[1] : paths[0]]],
    });
  }

  function more() {
    const next = list.slice(shown, shown + PAGE);
    $('bl-grid').insertAdjacentHTML('beforeend', next.map((a) => card(a)).join(''));
    shown += next.length;
    const left = list.length - shown;
    $('bl-more').hidden = left <= 0;
    $('bl-more').textContent = `Περισσότερα άρθρα (${num(left)})`;
  }

  $('bl-cats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    render();
  });
  let t;
  $('bl-q').value = state.q;
  $('bl-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = $('bl-q').value; render(); }, 150); });
  $('bl-more').addEventListener('click', more);
  $('bl-reset').addEventListener('click', () => { state.cat = ''; state.q = ''; $('bl-q').value = ''; render(); });

  fetch(RWI18n.data('blog.json')).then((r) => r.json()).then((d) => {
    cats = d.cats;
    articles = d.articles;
    if (state.cat && !cats[state.cat]) state.cat = '';
    renderCats();
    render();
  }).catch(() => { $('bl-count').textContent = 'Τα άρθρα δεν φορτώθηκαν.'; });

  // The way into the listings carries their number.
  fetch('data/listings.json').then((r) => r.json()).then((d) => { $('bl-cta-n').textContent = `Δες ${num(d.listings.length)} ακίνητα`; }).catch(() => {});
})();
