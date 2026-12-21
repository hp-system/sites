// Guide (guide.html?g=<topic>, rewize.com/odigoi/<topic>; English /en/guides/<topic>): one topic's articles on one
// page (docs/SEO-AUDIT-2026-12.md §5.3, P3 15). A new page: every article keeps its own URL, the guide only links
// to it. The topic, its articles and listings come from data/guides.json; an article also joins a guide by its own
// field guide: <topic> in blog.json (new articles, set in the CRM). The questions are the articles' own FAQ (rw-faq.js).
// In English a guide shows the articles rewize.com has in English; with fewer than 3 it is not indexed and lists the
// Greek ones after them.

(function guide() {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const num = (n) => Number(n).toLocaleString('el-GR');
  const date = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
  const en = RWI18n.lang === 'en';
  const MIN = 3;  // articles a guide needs in a language to be indexed in it
  const FAQ = 6;  // questions on the page, taken from the articles' own FAQ in turn
  const load = (p) => fetch(p).then((r) => r.json());
  const url = (a) => `article.html?a=${encodeURIComponent(a.slug)}`;
  const meta = (a) => `<span class="bl-meta"><time datetime="${a.date}">${esc(date(a.date))}</time>${a.read ? ` · ${a.read}' ανάγνωση` : ''}</span>`;
  let cats = {};

  function card(a, big = false, greek = false) {
    return `<a class="bl-card${big ? ' bl-card--big' : ''}" id="a${a.id}" href="${esc(url(a))}"${greek ? ' translate="no" lang="el"' : ''}>
      <span class="bl-card__img"><img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy"></span>
      <span class="bl-card__body">
        <span class="bl-tag">${esc(cats[a.cat] || a.cat)}</span>
        <h3 class="bl-card__title">${esc(a.title)}</h3>
        <span class="bl-card__desc">${esc(a.desc)}</span>
        ${meta(a)}
      </span>
    </a>`;
  }

  // An answer cut at a sentence end near 320 characters: the full one is in the article.
  function short(text) {
    if (text.length <= 340) return text;
    const cut = text.slice(0, 340);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('· '));
    return end > 160 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
  }

  // Round the articles in order, a question from each at a time, until FAQ: many articles have no FAQ of their own.
  async function faqs(list) {
    const per = await Promise.all(list.map((a) => load(RWI18n.data(`articles/${a.id}.json`))
      .then((body) => RWFaq.fromHtml(body.html).map(([q, ans]) => [q, short(ans), a])).catch(() => [])));
    const out = [];
    const key = (q) => q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const seen = new Set();  // two articles of a topic often ask the same question: once
    for (let i = 0; out.length < FAQ && per.some((p) => p[i]); i++) {
      per.forEach((p) => { if (p[i] && out.length < FAQ && !seen.has(key(p[i][0]))) { seen.add(key(p[i][0])); out.push(p[i]); } });
    }
    return out;
  }

  function missing() {
    RWSeo.notFound('Δεν βρέθηκε αυτός ο οδηγός');
    $('gd').innerHTML = '<section class="wrap at-missing gd-missing"><h1>Δεν βρέθηκε αυτός ο οδηγός</h1><p><a href="blog.html">Δες όλα τα άρθρα</a></p></section>';
  }

  Promise.all([load('data/guides.json'), load(RWI18n.data('blog.json')), load('data/blog.json')]).then(async ([g, blog, greek]) => {
    const key = RWRoute.param('g');
    const all = g.guides;
    const gd = all.find((x) => x.slug === key || x.slug_en === key);
    if (!gd) { missing(); return; }
    cats = { ...greek.cats, ...blog.cats };
    const c = gd[en ? 'en' : 'el'];
    const byId = (arts, id) => arts.find((a) => a.id === id);
    // The guide's own list first, in its order, then articles that name it (new ones, newest first).
    const pick = (arts) => [...gd.ids.map((id) => byId(arts, id)).filter(Boolean),
      ...arts.filter((a) => a.guide === gd.slug && !gd.ids.includes(a.id)).sort((x, y) => y.date.localeCompare(x.date))];
    const list = pick(blog.articles);
    const rest = en ? pick(greek.articles).filter((a) => !list.some((x) => x.id === a.id)) : [];
    const newest = [...list, ...rest].map((a) => a.updated || a.date).sort().pop();
    const thin = list.length < MIN;

    // Head
    const name = c.name;
    document.title = `${name}: ${en ? 'guide' : 'οδηγός'} | ReWize`;
    document.querySelector('meta[name="description"]').content = c.desc;
    $('gd-title').innerHTML = c.h1;
    $('gd-intro').innerHTML = esc(c.intro);
    $('gd-eyebrow').innerHTML = `Οδηγός · ${RWSeo.updated(newest)}`;
    $('gd-crumbs').innerHTML = `<li><a href="mix.html">Αρχική</a></li><li><a href="blog.html">Blog</a></li><li><span aria-current="page">${esc(name)}</span></li>`;
    $('gd-toc').innerHTML = [...list, ...rest].map((a) => `<li${rest.includes(a) ? ' translate="no" lang="el"' : ''}><a href="${esc(url(a))}">${esc(a.title)}</a></li>`).join('');

    // The article to start from, the next two beside it; the rest below.
    const lead = list.slice(0, 3);
    $('gd-lead').hidden = !lead.length;
    if (lead.length) $('gd-lead').insertAdjacentHTML('beforeend', `${card(lead[0], true)}<div class="bl-lead__side">${lead.slice(1).map((a) => card(a)).join('')}</div>`);
    const more = list.slice(3);
    $('gd-grid').innerHTML = more.map((a) => card(a)).join('');
    $('gd-count').textContent = `${num(list.length)} ${list.length === 1 ? 'άρθρο' : 'άρθρα'}`;
    $('gd-list-sec').hidden = !more.length && !rest.length;
    if (!more.length) { $('gd-list-title').textContent = 'Περισσότερα στα ελληνικά'; $('gd-count').hidden = true; }
    if (rest.length) {
      $('gd-greek').hidden = false;
      $('gd-greek').innerHTML = `${more.length ? '<h3 class="ar-more__h">Περισσότερα στα ελληνικά</h3>' : ''}<div class="bl-grid">${rest.map((a) => card(a, false, true)).join('')}</div>`;
    }

    // Listings and the other guides
    $('gd-homes').innerHTML = gd.homes.map(([href, el, e]) => `<li><a href="${esc(href)}">${esc(en ? e : el)}</a></li>`).join('');
    $('gd-others').innerHTML = all.filter((x) => x !== gd)
      .map((x) => `<li><a href="guide.html?g=${encodeURIComponent(x.slug)}">${esc(x[en ? 'en' : 'el'].name)}</a></li>`).join('');

    // SEO: a new URL in each language; an English guide with too few English articles is not indexed and has no
    // English pair. The articles are listed (ItemList) at their own rewize.com paths.
    const paths = [`/odigoi/${gd.slug}`, `/en/guides/${gd.slug_en}`];
    const enOk = !en || !thin;
    const enCount = en ? list.length : (await load('data/en/blog.json').catch(() => ({ articles: [] }))).articles.filter((a) => gd.ids.includes(a.id) || a.guide === gd.slug).length;
    RWSeo.set({
      el: paths[0], en: enCount >= MIN ? paths[1] : undefined, noindex: !enOk,
      crumbs: [['Αρχική', '/'], ['Blog', en ? '/en/blog/all-news' : '/blog/ola-ta-arthra'], [name, en ? paths[1] : paths[0]]],
    });
    RWSeo.items(list.map((a) => `${en ? '/en' : ''}/blog/${a.cat}/${a.slug}`));

    // Questions from the articles' own FAQ, each with the article it comes from.
    const qa = await faqs(list.length >= 2 ? list : [...list, ...rest]);
    if (qa.length >= 2) {
      $('gd-faq-sec').hidden = false;
      $('gd-faq').innerHTML = qa.map(([q, ans, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${esc(ans)} <a href="${esc(url(a))}">Διάβασε το άρθρο</a></p></details>`).join('');
      const s = document.createElement('script');
      s.type = 'application/ld+json';
      s.dataset.seo = 'faq';
      s.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })) });
      document.head.append(s);
    }
  }).catch(() => { $('gd-count').textContent = 'Ο οδηγός δεν φορτώθηκε.'; });

  // The way into the listings carries their number.
  fetch('data/listings.json').then((r) => r.json()).then((d) => { $('gd-cta-n').textContent = `Δες ${num(d.listings.length)} ακίνητα`; }).catch(() => {});
})();
