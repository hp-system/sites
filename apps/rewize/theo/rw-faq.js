// The FAQ section an article writes in its own text, as [question, answer] pairs (rw-faq.js). Used by the article
// page (FAQPage, docs/SEO-AUDIT-2026-12.md T8) and by the guide pages (guide.html), which show a question or two
// from each article of their topic.
//
//   RWFaq.of(root)     root: the article's text as a DOM element (h2 headings)
//   RWFaq.fromHtml(h)  the article's HTML as data/articles/<id>.json has it (h1 headings become h2)

(() => {
  // The article's own FAQ section ("Συχνές ερωτήσεις", "FAQ" heading), as [question, answer] pairs for FAQPage
  // (docs/SEO-AUDIT-2026-12.md T8). The articles write it in several ways: a question as a heading or a paragraph of
  // its own, a bold question with its answer after it in the same paragraph, or both in one plain paragraph.
  function of(root) {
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

  function fromHtml(html) {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    root.querySelectorAll('h1').forEach((h) => { const h2 = doc.createElement('h2'); h2.innerHTML = h.innerHTML; h.replaceWith(h2); });
    return of(root);
  }

  window.RWFaq = { of, fromHtml };
})();
