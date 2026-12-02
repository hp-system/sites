// Headings without a visible colon (Sergei 2026-12-02 «двоеточия в заголовках нам не нужны … для вида некрасиво»).
// George's titles keep the «Topic: what it is about» form, so search engines and screen readers still get
// the colon: it stays in the text, hidden on screen (sr-only), and the part after it starts a new line —
// the same treatment as the home H1 (#347) and the guide H1 (#377). One place for every page and every
// language: the middleware runs this over each HTML page, so articles, guides and i18n headings all follow.
//
// Only the first «: » that sits in a heading's own text (or inside the one link wrapping it) is split; «10:00» and a
// heading that already hides its colon stay as they are.

const HEADING = /<h([1-3])(\s[^>]*)?>([\s\S]*?)<\/h\1>/g;

function splitInner(inner: string): string | null {
  if (inner.includes('sr-only')) return null;
  // a heading that is one link or span around its text (card titles): split inside it
  const wrap = /^(\s*<(a|span)\b[^>]*>)([\s\S]*)(<\/\2>\s*)$/.exec(inner);
  if (wrap && !new RegExp(`<${wrap[2]}\b`).test(wrap[3])) { const s = splitInner(wrap[3]); return s === null ? null : wrap[1] + s + wrap[4]; }
  // walk the top-level text: a tag that opens raises the depth, a closing tag lowers it
  let depth = 0;
  const re = /<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  const VOID = new Set(['br', 'img', 'wbr', 'hr', 'input', 'source']);
  while ((m = re.exec(inner))) {
    if (m[4] !== undefined) {
      if (depth !== 0) continue;
      const k = m[4].search(/:(\s+\S|\s*$)/);   // «: » mid-text, or a colon closing the text before a <br>
      if (k < 0) continue;
      const at = m.index + k;
      const before = inner.slice(0, at);
      const after = inner.slice(at + 1).replace(/^\s*(<br\b[^>]*>\s*)?/, '');
      if (before.replace(/<[^>]*>/g, '').trim().length < 2 || after.replace(/<[^>]*>/g, '').trim().length < 2) return null;
      return `${before}<span class="sr-only">: </span><span class="h-col">${after}</span>`;
    }
    const name = m[2].toLowerCase();
    if (m[3] || VOID.has(name)) continue;
    depth += m[1] ? -1 : 1;
  }
  return null;
}

export function splitHeadingColons(html: string): string {
  return html.replace(HEADING, (all, level: string, attrs: string | undefined, inner: string) => {
    const s = splitInner(inner);
    return s === null ? all : `<h${level}${attrs ?? ''}>${s}</h${level}>`;
  });
}
