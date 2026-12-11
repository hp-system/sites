// The site in English: loaded first in every page's <head>. Greek stays the source; in English
// every text the page shows (and every text its scripts draw later) is looked up in a dictionary
// and replaced, so the pages' scripts and data keep working in Greek underneath.
//
// Language: ?lang=en|el (remembered in localStorage rw-lang), else the remembered one, else DEFAULT (Greek).
// The header's GR/EN menu switches it. Content that rewize.com has in English (listing
// descriptions, area guides, articles) is chosen by the page scripts through RWI18n.lang.
//
// The dictionary (i18n/en.js, built by tools/i18n/build.py from tools/i18n/en/*.json) has:
//   text:     Greek → English, numbers written as {0}, {1}… ("{0} υπνοδωμάτια" → "{0} bedrooms"),
//             {0:ord} for an ordinal ("{0}ος όροφος" → "{0:ord} floor")
//   blocks:   an element whose text is split by inline tags ("Στοιχεία <span>ακινήτου</span>"):
//             its whole text → the English parts, one per text node (["Property ", "details"])
//   patterns: [regex, English with $1…], each group translated again (place names in sentences)
// A word with two meanings is told apart by data-i18n="<context>" on its element (or above it), looked
// up as "<context>|<Greek>" first: data-i18n="time" + "time|Μεσημέρι" → "Midday", not the village.
// Numbers then follow English use: 170.000 € → €170,000, 2,5 → 2.5. Dates use en-GB.
// What is not found is kept in RWI18n.misses (tools/i18n/scan.mjs lists it).

// App mode: the site inside the ReWize iOS app (docs/IOS-APP.md). On when the app's bridge is there
// (webkit.messageHandlers.rewize), or with ?app=ios to try it in a browser (kept for the visit).
// The app draws its own bars, sign-in and chat: html.rw-app hides the site's (app.css), and the pages
// ask the app through RWApp.post({type: 'signIn' | 'chat' | 'alertsOn', …}). Here first, as every
// page loads this file in its <head>, so nothing flashes and every script sees the same answer.
(() => {
  const bridge = () => window.webkit?.messageHandlers?.rewize;
  let on = !!bridge();
  try {
    if (new URLSearchParams(location.search).get('app') === 'ios') sessionStorage.setItem('rw-app', 'ios');
    on = on || sessionStorage.getItem('rw-app') === 'ios';
  } catch { /* storage blocked */ }
  if (on) document.documentElement.classList.add('rw-app');
  // True when the app took it; in a browser (?app=ios) it is only logged, and the page does its own thing.
  const post = (msg) => {
    if (!on) return false;
    if (bridge()) { bridge().postMessage(msg); return true; }
    console.info('[RWApp]', JSON.stringify(msg));
    return false;
  };
  // The page's own bars, drawn by the app (iOS 27: the tabs stay, the page's actions sit above them, its
  // tools on the photo). RWApp.bar({ bottom: [item…], top: [item…] }), again whenever they change; an item:
  // { id, label, short?, icon (SF Symbol, or "WhatsApp"), kind: 'primary' | 'plain' | 'icon', badge?, on?, run }.
  // The app calls RWApp.tap(id) and the item's run() does what the site's own control does.
  let runs = {};
  let last = '';
  const bar = (spec = {}) => {
    if (!on) return;
    const t = (s) => (s && window.RWI18n ? RWI18n.t(s) : s);
    const next = {};
    const items = (list) => (list || []).filter(Boolean).map(({ run, ...it }) => {
      next[it.id] = run;
      return { ...it, label: t(it.label), short: t(it.short), shareTitle: t(it.shareTitle) };
    });
    const msg = { type: 'bar', bottom: items(spec.bottom), top: items(spec.top) };
    runs = next;
    const s = JSON.stringify(msg);
    if (s !== last) { last = s; post(msg); }
  };
  const tap = (id) => { runs[id]?.(); };
  window.RWApp = { on, post, bar, tap };
})();

(() => {
  const KEY = 'rw-lang';
  const asked = new URLSearchParams(location.search).get('lang');
  const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  if (asked === 'en' || asked === 'el') { try { localStorage.setItem(KEY, asked); } catch { /* private window */ } }
  const DEFAULT = 'el';  // the English artifact's build (tools/build_share.py) sets 'en'
  const lang = asked === 'en' || asked === 'el' ? asked : stored === 'en' || stored === 'el' ? stored : DEFAULT;
  document.documentElement.lang = lang;

  const GREEK = /[Ͱ-Ͽἀ-῿]/;
  const NUM = /(?<!\{)\d+(?:[.,]\d+)*(?![\d}]|:ord})/g;  // a number, but not the {0} of a dictionary key
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'content', 'value', 'data-tip', 'data-example', 'data-say'];
  const INLINE = new Set(['SPAN', 'B', 'STRONG', 'EM', 'I', 'A', 'SMALL', 'BR', 'SUP', 'SUB', 'MARK', 'U', 'TIME', 'ABBR', 'S']);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'svg']);  // a <textarea>'s text is its starting value: translated too
  const text = new Map(), blocks = new Map(), patterns = [];
  const misses = new Map();  // key → { kind, key, parts?, page, where }
  const done = new WeakSet();
  const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');

  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  // "170.000 € σε 2 δόσεις" → key "{0} € σε {1} δόσεις", nums ["170.000", "2"]
  function keyOf(s) {
    const nums = [];
    const key = norm(s).replace(NUM, (n) => `{${nums.push(n) - 1}}`);
    return { key, nums };
  }
  // {0} is the number as it was; {0:ord} its English ordinal (1st, 2nd, 23rd).
  const ord = (n) => { const v = Number(n), t = v % 100; return v + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] || 'th'); };
  const fill = (en, nums) => en.replace(/\{(\d+)(:ord)?\}/g, (m, i, o) => (nums[i] == null ? m : o ? ord(nums[i]) : nums[i]));

  // Greek number style to English: decimal comma to point, thousands point to comma, € in front.
  function numbers(s) {
    return s
      .replace(/(\d),(\d{1,2})(?!\d)/g, '$1\u0001$2')
      .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1,')
      .replace(/\u0001/g, '.')
      .replace(/(-|−|\+)?(\d[\d,.]*)(\s| )?€/g, (m, sign, n) => `${sign || ''}€${n}`);
  }

  function lookup(s, ctx) {
    const { key, nums } = keyOf(s);
    if (!key) return s;
    if (ctx && text.has(`${ctx}|${key}`)) return fill(text.get(`${ctx}|${key}`), nums);
    if (text.has(key)) return fill(text.get(key), nums);
    for (const [re, en] of patterns) {
      const m = norm(s).match(re);
      if (!m) continue;
      // Every Greek group must be known too (a place name), or the pattern does not apply.
      const groups = m.map((g, i) => (i && g && GREEK.test(g) ? lookup(g) : g ?? ''));  // [0] is the whole match
      if (groups.slice(1).some((g) => g == null)) continue;
      return en.replace(/\$(\d)/g, (x, i) => groups[i] ?? '');
    }
    return null;
  }

  // One string, keeping its outer spaces. Returns the English, or null (a miss).
  function tr(s, ctx) {
    if (!GREEK.test(s)) return s;
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
    const en = lookup(s, ctx);
    return en == null ? null : lead + en + tail;
  }

  function miss(kind, key, extra) {
    if (!misses.has(key)) misses.set(key, { kind, key, page, ...extra });
  }

  function textNode(n) {
    if (n.parentElement?.closest('[translate="no"]')) return;
    if (done.has(n) || !GREEK.test(n.data)) { if (/\d|€/.test(n.data) && !done.has(n)) setData(n, numbers(n.data)); return; }
    // data-i18n="time" on an element or above it: its words are looked up as "time|<Greek>" first.
    const en = tr(n.data, n.parentElement?.closest('[data-i18n]')?.dataset.i18n);
    if (en == null) { miss('text', keyOf(n.data).key, { where: where(n.parentElement) }); return; }
    setData(n, numbers(en));
    done.add(n);
  }
  function setData(n, v) { if (n.data !== v) n.data = v; }

  function where(el) {
    if (!el) return '';
    const id = el.closest('[id]');
    return `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}${id ? ' in #' + id.id : ''}`;
  }

  // An element whose Greek is split over inline tags is translated as one sentence.
  function block(el) {
    if (el.childNodes.length < 2 || el.childNodes.length > 12) return false;
    const nodes = [];
    for (const c of el.childNodes) {
      if (c.nodeType === 1 && c.getAttribute('translate') === 'no') continue;  // what the user typed, quoted in the sentence
      if (c.nodeType === 3) { if (c.data.trim()) nodes.push(c); }
      else if (c.nodeType === 1 && INLINE.has(c.tagName)) {
        for (const g of c.childNodes) {
          if (g.nodeType === 3) { if (g.data.trim()) nodes.push(g); } else if (g.nodeType === 1 && g.tagName !== 'BR') return false;
        }
      } else if (c.nodeType !== 8) return false;
    }
    // A sentence has words of its own between the tags (a row of links is not one).
    if (nodes.filter((n) => GREEK.test(n.data)).length < 2 || ![...el.childNodes].some((c) => c.nodeType === 3 && GREEK.test(c.data))) return false;
    const whole = keyOf(nodes.map((n) => n.data).join(' '));
    if (!blocks.has(whole.key)) {
      // No sentence entry: each piece on its own, if all are known.
      const parts = nodes.map((n) => tr(n.data));
      if (parts.every((p) => p != null)) { nodes.forEach((n, i) => { setData(n, numbers(parts[i])); done.add(n); }); return true; }
      miss('block', whole.key, { parts: nodes.map((n) => keyOf(n.data).key), where: where(el) });
      return true;
    }
    const en = blocks.get(whole.key);
    let i = 0;  // the numbers run through the parts in order
    nodes.forEach((n, j) => {
      const count = (n.data.match(NUM) || []).length;
      const part = (en[j] ?? '').replace(/\{(\d+)\}/g, (m, k) => whole.nums[Number(k)] ?? m);
      const lead = n.data.match(/^\s*/)[0], tail = n.data.match(/\s*$/)[0];
      setData(n, numbers(lead + part.trim() + tail));
      done.add(n);
      i += count;
    });
    return true;
  }

  function attrs(el) {
    if (el.closest('[translate="no"]')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || !GREEK.test(v)) continue;
      if (a === 'value' && !(el.tagName === 'INPUT' && /^(button|submit|reset)$/.test(el.type))) continue;
      if (a === 'content' && el.tagName !== 'META') continue;
      const en = tr(v);
      if (en == null) miss('attr', keyOf(v).key, { attr: a, where: where(el) });
      else el.setAttribute(a, numbers(en));
    }
  }

  function walk(root) {
    if (root.nodeType === 1 && root.closest('[translate="no"]')) return;
    if (root.nodeType === 3) { if (root.parentElement && !SKIP.has(root.parentElement.tagName)) textNode(root); return; }
    if (root.nodeType !== 1 || SKIP.has(root.tagName)) {
      if (root.tagName === 'svg') root.querySelectorAll('text, tspan, title').forEach((t) => t.childNodes.forEach((c) => c.nodeType === 3 && textNode(c)));
      return;
    }
    attrs(root);
    if (block(root)) { root.querySelectorAll('*').forEach(attrs); return; }
    for (const c of [...root.childNodes]) walk(c);
  }

  // The page stays hidden until it is translated (scripts at the end of <body> have run by then);
  // what comes later is translated as it comes.
  function start() {
    const hide = document.createElement('style');
    hide.textContent = 'body { visibility: hidden !important; }';
    document.head.appendChild(hide);
    const go = () => { switcher(); walk(document.documentElement); observe(); hide.remove(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  }

  // The header's GR/EN menu and the footer's languages switch the page here (they linked to rewize.com).
  function switcher() {
    const other = lang === 'en' ? 'el' : 'en';
    const label = document.querySelector('#rw-lang-btn span.relative');
    if (label) label.textContent = lang === 'en' ? 'EN' : 'GR';
    const item = document.querySelector('#rw-lang-menu a');
    if (item) { item.textContent = other === 'en' ? 'EN' : 'GR'; item.href = RWI18n.href(other); item.lang = other; }
    document.querySelectorAll('a[href="https://rewize.com"], a[href="https://rewize.com/en"]').forEach((a) => {
      const to = a.getAttribute('href').endsWith('/en') ? 'en' : 'el';
      a.href = RWI18n.href(to);
      a.lang = to;
      a.setAttribute('translate', 'no');  // each language by its own name
      if (to === lang) a.setAttribute('aria-current', 'true');
    });
  }

  function observe() {
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') { done.delete(m.target); const p = m.target.parentElement; if (p && !SKIP.has(p.tagName)) { if (!(p.parentElement && block(p.parentElement))) textNode(m.target); } }
        else if (m.type === 'attributes') attrs(m.target);
        else m.addedNodes.forEach((n) => {
          // A text node added into a sentence: take the sentence again.
          if (n.nodeType === 3 && n.parentElement && block(n.parentElement)) return;
          walk(n);
        });
      }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // Dates in English; numbers keep their Greek form and are rewritten by numbers() above.
  if (lang === 'en') {
    const fix = (l) => (l === 'el-GR' || l === 'el' ? 'en-GB' : l);
    for (const m of ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']) {
      const orig = Date.prototype[m];
      Date.prototype[m] = function (l, o) { return orig.call(this, fix(l), o); };
    }
    const DTF = Intl.DateTimeFormat;
    Intl.DateTimeFormat = function (l, o) { return new DTF(fix(l), o); };
    Intl.DateTimeFormat.prototype = DTF.prototype;
    Intl.DateTimeFormat.supportedLocalesOf = DTF.supportedLocalesOf;
    const RTF = Intl.RelativeTimeFormat;
    if (RTF) { Intl.RelativeTimeFormat = function (l, o) { return new RTF(fix(l), o); }; Intl.RelativeTimeFormat.prototype = RTF.prototype; }
  }

  window.RWI18n = {
    lang,
    // Content with an English version: RWI18n.pick(obj, 'desc') → obj.desc_en in English (if any), else obj.desc_el / obj.desc
    pick: (o, k) => (lang === 'en' && o?.[`${k}_en`]) || o?.[`${k}_el`] || o?.[k],
    // Data with an English copy in data/en/ (areas, blog, articles): its path in this language.
    data: (p) => (lang === 'en' && /^(areas\.json|blog\.json|articles\/)/.test(p) ? `data/en/${p}` : `data/${p}`),
    t: (s) => (lang === 'en' ? numbers(tr(s) ?? s) : s),
    add(d) {
      Object.entries(d.text || {}).forEach(([k, v]) => text.set(keyOf(k).key, v));
      Object.entries(d.blocks || {}).forEach(([k, v]) => blocks.set(keyOf(k).key, v));
      (d.patterns || []).forEach(([re, en]) => patterns.push([new RegExp(re), en]));
    },
    start,
    misses: () => [...misses.values()],
    // The header's language menu: a link to the other language.
    href: (to) => { const u = new URL(location.href); u.searchParams.set('lang', to); return u.pathname.split('/').pop() + u.search + u.hash; },
  };

  if (lang === 'el') document.addEventListener('DOMContentLoaded', switcher, { once: true });
  // English place names, in both languages: a place field takes "Kalamaria" on the Greek site too (search-core.js).
  document.write('<script src="i18n/places.js"><\/script>');
  if (lang === 'en') {
    // The dictionary loads in order before the page goes on; then translation starts and follows the page.
    document.write('<script src="i18n/en.js"><\/script><script>RWI18n.start()<\/script>');
  }
})();
