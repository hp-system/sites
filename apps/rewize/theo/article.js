// Blog article (article.html?a=<slug>): one template for rewize.com's articles. The list entry (title,
// category, photo, date) comes from data/blog.json, the text from data/articles/<id>.json; the listings
// for the article's subject are the catalogue's, so they match the list page. Also writes the page's
// title, description, canonical URL and structured data (Article, BreadcrumbList), which rewize.com
// renders on the server.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('el-GR');
const euro = (n) => `${num(Math.round(n))}\u00A0€`;
const date = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });

// rewize.com's listings search under each article, as the list page's filters.
const TOPIC = {
  polisi: { mode: 'sale', cat: 'res', title: 'Σπίτια προς πώληση' },
  enoikiasi: { mode: 'rent', cat: 'res', title: 'Σπίτια προς ενοικίαση' },
  oikopeda: { mode: 'sale', cat: 'land', title: 'Οικόπεδα προς πώληση' },
  foititika: { mode: 'rent', cat: 'res', ft: [86], title: 'Φοιτητικά σπίτια' },
};
const CITY = { thessaloniki: ['Θεσσαλονίκη', 'στη Θεσσαλονίκη'], athina: ['Αθήνα', 'στην Αθήνα'] };

let cats = {};
let articles = [];
let art;

// Where an article's own links should go in the concept: rewize.com pages it has, here.
function localHref(href) {
  let u;
  try { u = new URL(href, 'https://rewize.com/'); } catch (e) { return null; }
  if (!/(^|\.)rewize\.com$/.test(u.hostname) || u.hostname.startsWith('agents.')) return null;
  const path = decodeURIComponent(u.pathname).replace(/\/+$/, '');
  if (path === '' || path === '/el') return 'mix.html';
  if (path.startsWith('/akinita')) return 'list.html';
  const m = path.match(/^\/blog\/([^/]+)(?:\/([^/]+))?$/);
  if (m && m[2] && articles.some((a) => a.slug === m[2])) return `article.html?a=${encodeURIComponent(m[2])}`;
  if (m && !m[2]) return cats[m[1]] ? `blog.html?cat=${m[1]}` : 'blog.html';
  if (path === '/epikoinonia') return 'contact.html';
  return null;
}

// rewize.com's HTML, reduced to text tags: no empty headings, no inline styles, h1 → h2.
function clean(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const keep = new Set(['P', 'H2', 'H3', 'H4', 'STRONG', 'EM', 'B', 'I', 'UL', 'OL', 'LI', 'BR', 'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BLOCKQUOTE']);
  const walk = (node) => {
    for (const el of [...node.children]) {
      walk(el);
      if (el.tagName === 'H1') { const h = doc.createElement('h2'); h.innerHTML = el.innerHTML; el.replaceWith(h); continue; }
      if (!keep.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      const allowed = { A: ['href'], IMG: ['src', 'alt'] }[el.tagName] || [];
      [...el.attributes].forEach((a) => { if (!allowed.includes(a.name)) el.removeAttribute(a.name); });
      if (el.tagName === 'A') {
        const local = localHref(el.getAttribute('href') || '');
        if (local) el.setAttribute('href', local);
        else { el.target = '_blank'; el.rel = 'noopener'; }
      }
      if (el.tagName === 'IMG') { el.loading = 'lazy'; el.setAttribute('onerror', 'this.remove()'); }
      if (!['BR', 'IMG'].includes(el.tagName) && !el.textContent.trim() && !el.querySelector('img')) el.remove();
    }
  };
  const root = doc.body.firstElementChild;
  walk(root);
  // Leading <br>s and a first heading that only repeats the title add nothing.
  while (root.firstElementChild && root.firstElementChild.tagName === 'BR') root.firstElementChild.remove();
  return root;
}

function listingCard(l) {
  const price = l.ask ? 'Τιμή κατόπιν αιτήματος' : euro(l.price) + (l.mode === 'rent' ? ' / μήνα' : '');
  const chips = [];
  if (l.bed > 0) chips.push(`${l.bed} ${l.bed === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`);
  if (l.bath > 0) chips.push(`${l.bath} ${l.bath === 1 ? 'μπάνιο' : 'μπάνια'}`);
  return `<a class="card" href="https://rewize.com/akinito/${l.id}" target="_blank" rel="noopener">
    <div class="card__media"><img width="800" height="600" src="${RWData.photo(l.id, l.img)}" alt="" loading="lazy">${l.lux ? '<span class="badge">Luxury</span>' : ''}</div>
    <div class="card__price">${esc(price)}</div>
    <div class="card__title">${esc(l.type)} ${esc(l.sqm)} m<sup>2</sup></div>
    <div class="card__area">${esc(l.area && l.area !== l.muni ? `${l.area}, ${l.muni}` : l.muni)}</div>
    ${chips.length ? `<div class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
  </a>`;
}

function articleCard(a) {
  return `<a class="at-rel" href="article.html?a=${encodeURIComponent(a.slug)}">
    <span class="at-rel__img"><img width="800" height="533" src="${esc(a.img)}" alt="" loading="lazy"></span>
    <span class="at-tag">${esc(cats[a.cat] || a.cat)}</span>
    <span class="at-rel__title">${esc(a.title)}</span>
    <span class="at-rel__meta">${esc(date(a.date))}${a.read ? ` · ${a.read}' ανάγνωση` : ''}</span>
  </a>`;
}

function render(body, listings) {
  const a = art;
  const catName = cats[a.cat] || a.cat;
  const url = `https://rewize.com${RWI18n.lang === 'en' && !greekOnly ? '/en' : ''}/blog/${a.cat}/${a.slug}`;
  if (greekOnly) {
    // Shown as it is, in Greek, with a note.
    ['at-title', 'at-dek', 'at-text', 'at-toc', 'at-img'].forEach((id) => $(id).setAttribute('translate', 'no'));
    document.querySelectorAll('title, meta[name="description"]').forEach((el) => el.setAttribute('translate', 'no'));
    $('at-text').insertAdjacentHTML('beforebegin', '<p class="at-only-el">This article is available in Greek only.</p>');
  }
  // Some SEO titles already end in the brand; the brand goes when it would take the title past 60 characters.
  const t0 = (body.title2 || a.title).replace(/\s*[|—–-]\s*ReWize\s*$/i, '');
  document.title = t0.length + 9 > 60 ? t0 : `${t0} | ReWize`;
  document.querySelector('meta[name="description"]').content = a.desc;
  $('at-canonical').href = url;
  // Greek and English are the same article id; an article rewize.com has only in Greek has no English twin.
  RWSeo.set({ el: pair.el || `/blog/${a.cat}/${a.slug}`, en: pair.en, type: 'article', image: a.img });

  $('at-crumbs').innerHTML = [['Αρχική', 'mix.html'], ['Blog', 'blog.html'], [catName, `blog.html?cat=${a.cat}`]]
    .map(([t, h]) => `<li><a href="${esc(h)}">${esc(t)}</a></li>`).join('') + `<li${greekOnly ? ' translate="no"' : ''}><span aria-current="page">${esc(a.title)}</span></li>`;
  $('at-tag').textContent = catName;
  $('at-tag').href = `blog.html?cat=${a.cat}`;
  $('at-title').textContent = a.title;
  $('at-dek').textContent = a.desc;
  $('at-author').textContent = a.author;
  $('at-avatar').textContent = a.author.split(/\s+/).map((w) => w[0]).join('').slice(0, 2);
  // "Ενημερώθηκε" when the text changed after it went out (blog.json has no such date yet: rewize.com's backend gives it).
  const upd = a.updated && a.updated > a.date ? ` · ${RWSeo.updated(a.updated)}` : '';
  $('at-meta').innerHTML = `<time datetime="${a.date}">${esc(date(a.date))}</time>${upd}${a.read ? ` · ${a.read}' ανάγνωση` : ''}`;
  $('at-img').src = a.img;
  $('at-img').alt = a.title;
  $('at-fb').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  $('at-in').href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
  $('at-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); $('at-copy-label').textContent = 'Αντιγράφηκε'; } catch (e) { $('at-copy-label').textContent = url; }
    setTimeout(() => { $('at-copy-label').textContent = 'Αντιγραφή συνδέσμου'; }, 2500);
  });

  // Text and contents
  const root = clean(body.html);
  const first = root.firstElementChild;
  if (first && /^H\d$/.test(first.tagName) && first.textContent.trim().length > 20 && a.title.includes(first.textContent.trim().slice(0, 20))) first.remove();
  faq = faqOf(root);
  const heads = [...root.querySelectorAll('h2')];
  heads.forEach((h, i) => { h.id = `s${i + 1}`; });
  $('at-text').innerHTML = root.innerHTML;
  if (body.yt) $('at-text').insertAdjacentHTML('afterbegin', video(body.yt, a.title));
  if (body.yt2) $('at-text').insertAdjacentHTML('beforeend', video(body.yt2, a.title));
  $('at-toc').innerHTML = heads.map((h) => `<li><a href="#${h.id}">${esc(h.textContent)}</a></li>`).join('');
  if (heads.length < 2) document.querySelector('.at-toc').hidden = true;
  const links = [...$('at-toc').querySelectorAll('a')];
  const mark = () => {
    let cur = heads[0];
    for (const h of heads) if (h.getBoundingClientRect().top < window.innerHeight * 0.3) cur = h;
    links.forEach((l) => l.classList.toggle('is-on', cur && l.hash === `#${cur.id}`));
    const t = $('at-text').getBoundingClientRect();
    $('at-progress').style.transform = `scaleX(${Math.min(1, Math.max(0, -t.top / Math.max(1, t.height - window.innerHeight)))})`;
  };
  window.addEventListener('scroll', mark, { passive: true });
  mark();

  // Listings for the subject
  const [kind, city] = (body.topic.key || '').split('-');
  const topic = TOPIC[kind];
  if (topic && listings.length) {
    const [pref, inCity] = CITY[city] || [null, ''];
    const f = { ...RWSearch.empty(topic.mode), cat: topic.cat, ...(topic.ft ? { ft: topic.ft } : {}),
      places: pref ? [{ key: `pref|${pref}`, test: (l) => l.pref === pref }] : [] };
    const hits = listings.filter((l) => RWSearch.matches(l, f)).sort((x, y) => y.id - x.id);
    if (hits.length) {
      $('at-homes-sec').hidden = false;
      $('homes-title').innerHTML = `${esc(topic.title)} <span class="soft">${esc(inCity)}</span>`;
      $('at-homes').innerHTML = hits.slice(0, 3).map(listingCard).join('');
      $('at-homes-all').href = `list.html?${RWSearch.toParams(f)}`;
      $('at-homes-all').textContent = `Όλα τα ${num(hits.length)}`;
    }
  }

  // More to read: the same category first, then the newest of the rest
  const others = articles.filter((x) => x.id !== a.id);
  const related = [...others.filter((x) => x.cat === a.cat), ...others.filter((x) => x.cat !== a.cat)].slice(0, 3);
  $('at-related').innerHTML = related.map(articleCard).join('');

  const ld = [
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.title, description: a.desc, image: a.img,
      datePublished: a.date, dateModified: a.updated || a.date, inLanguage: RWI18n.lang === 'en' && !greekOnly ? 'en' : 'el',
      articleSection: catName, author: { '@type': 'Person', name: a.author }, publisher: { '@id': RWSeo.ORG }, mainEntityOfPage: url },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Αρχική', 'https://rewize.com/'], ['Blog', RWI18n.lang === 'en' ? 'https://rewize.com/en/blog/all-news' : 'https://rewize.com/blog/ola-ta-arthra'], [catName, `https://rewize.com${RWI18n.lang === 'en' && !greekOnly ? '/en' : ''}/blog/${a.cat}`], [a.title, url]]
      .map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ];
  if (faq.length >= 2) {
    ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, ans]) => ({
      '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })) });
  }
  const s = document.createElement('script');
  s.type = 'application/ld+json';
  s.textContent = JSON.stringify(ld);
  document.head.append(s);
}

// The article's own FAQ section ("Συχνές ερωτήσεις", "FAQ" heading), as [question, answer] pairs for FAQPage
// (docs/SEO-AUDIT-2026-12.md T8). The articles write it in several ways: a question as a heading or a paragraph of
// its own, a bold question with its answer after it in the same paragraph, or both in one plain paragraph.
let faq = [];
function faqOf(root) {
  const head = [...root.querySelectorAll('h2')].find((h) => /συχνές ερωτήσεις|frequently asked|faq/i.test(h.textContent));
  if (!head) return [];
  const QM = /[?;;]$/;
  const out = [];
  const add = (q, ans) => out.push([q.trim(), ans.trim()]);
  const more = (ans) => { if (out.length) out[out.length - 1][1] = `${out[out.length - 1][1]} ${ans}`.trim(); };
  for (let el = head.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const strong = el.firstElementChild?.tagName === 'STRONG' && el.textContent.trim().startsWith(el.firstElementChild.textContent.trim())
      ? el.firstElementChild.textContent.replace(/\s+/g, ' ').trim() : '';
    if (/^H[3-6]$/.test(el.tagName) || (QM.test(text) && text.length < 200)) add(text, '');
    else if (strong && QM.test(strong)) add(strong, text.slice(strong.length));
    else if (el.tagName === 'P' && /^(.{10,160}?[?;;])\s+(.+)$/.test(text) && (!out.length || out.at(-1)[1])) {  // a paragraph that opens with a question, after an answer
      const [, q, ans] = text.match(/^(.{10,160}?[?;;])\s+(.+)$/);
      add(q, ans);
    } else more(text);
  }
  return out.filter(([q, ans]) => q && ans);
}

// A video loads its player (and YouTube's cookies) only after a click.
function video(id, title) {
  return `<figure class="at-video"><button type="button" class="at-video__play" onclick="this.outerHTML='<iframe src=&quot;https://www.youtube-nocookie.com/embed/${id}?autoplay=1&amp;rel=0&quot; title=&quot;Βίντεο&quot; allow=&quot;autoplay; encrypted-media; fullscreen&quot;></iframe>'">
    <img width="480" height="360" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy"><span class="at-video__btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></span>
    <span class="sr-only">Αναπαραγωγή βίντεο: ${esc(title)}</span></button></figure>`;
}

const slug = RWRoute.param('a');
const load = (p) => fetch(p).then((r) => r.json());
let greekOnly = false;  // in English, an article rewize.com has only in Greek
let pair = {};  // the article's Greek and English paths on rewize.com (the same id in both)
load(RWI18n.data('blog.json')).then(async (d) => {
  cats = d.cats;
  articles = d.articles;
  art = articles.find((a) => a.slug === slug) || (!slug && articles[0]);
  let text = art && RWI18n.data(`articles/${art.id}.json`);
  if (!art && RWI18n.lang === 'en') {
    // A link to a Greek article: its English version (the same id), else the Greek one.
    const el = await load('data/blog.json');
    const g = el.articles.find((a) => a.slug === slug);
    art = g && articles.find((a) => a.id === g.id);
    if (art) text = RWI18n.data(`articles/${art.id}.json`);
    else if (g) { art = g; greekOnly = true; cats = { ...el.cats, ...cats }; text = `data/articles/${g.id}.json`; }
  }
  if (!art) {
    RWSeo.notFound('Δεν βρέθηκε αυτό το άρθρο');
    $('at').innerHTML = `<section class="wrap at-missing"><h1>Δεν βρέθηκε αυτό το άρθρο</h1><p><a href="blog.html">Δες όλα τα άρθρα</a></p></section>`;
    return null;
  }
  const [gl, en] = await Promise.all([load('data/blog.json'), load('data/en/blog.json')]).catch(() => [{ articles: [] }, { articles: [] }]);
  const ga = gl.articles.find((x) => x.id === art.id);
  const ea = en.articles.find((x) => x.id === art.id);
  pair = { el: ga && `/blog/${ga.cat}/${ga.slug}`, en: ea && `/en/blog/${ea.cat}/${ea.slug}` };
  return Promise.all([
    load(text),
    fetch('data/listings.json').then((r) => r.json()).then((c) => c.listings).catch(() => []),
  ]).then(([body, listings]) => render(body, listings));
}).catch(() => { $('at').innerHTML = '<section class="wrap at-missing"><h1>Το άρθρο δεν φορτώθηκε.</h1></section>'; });
