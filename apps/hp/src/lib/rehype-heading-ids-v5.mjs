// Heading ids exactly as Astro 5 made them (sites #539).
// Astro 6 changed Markdown heading ids: a heading that ends in a special character now keeps a trailing hyphen
// («…accounts )» → `…-accounts-`, upgrade guide v6 «Changed: Markdown heading ID generation»). Our pages link
// to these anchors (side menus of the legal pages, shared links), so the ids must not change. This plugin runs
// before Astro's own rehypeHeadingIds (user rehype plugins run first), makes the same github-slugger id and
// drops one trailing hyphen from a generated id, as Astro 5 did; Astro then keeps the id it finds.
import { rehypeHeadingIds } from '@astrojs/markdown-remark';

const isHeading = (n) => n.type === 'element' && /^h[1-6]$/.test(n.tagName);
function headings(node, out = []) {
  if (isHeading(node)) out.push(node);
  for (const c of node.children ?? []) headings(c, out);
  return out;
}

export function rehypeHeadingIdsV5() {
  const astro = rehypeHeadingIds();
  return function (tree, file) {
    const all = headings(tree);
    const own = new Set(all.filter((h) => typeof h.properties?.id === 'string'));
    astro(tree, file);
    for (const h of all) {
      const id = h.properties?.id;
      if (!own.has(h) && typeof id === 'string' && id.endsWith('-')) h.properties.id = id.slice(0, -1);
    }
  };
}
