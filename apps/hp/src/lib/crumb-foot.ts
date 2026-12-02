// The breadcrumb at the end of the page on phones and tablets, on every page (Sergei 2026-12-02 «все хлебные крошки на
// мобильной версии должны уйти вниз страницы, в таком же виде как они вверху»). The list and the property page print their
// own copy at the end (.crumb--foot); every other page has its breadcrumb moved here, under the content, and moved back
// when the screen grows to desktop. The HTML keeps it at the top (search engines read it there).
const PHONE = matchMedia('(max-width: 1023px)');

function start() {
  const main = document.querySelector('main');
  if (!main || main.querySelector('.crumb--foot')) return;   // the page has its own end copy
  const navs = Array.from(main.querySelectorAll<HTMLElement>('nav.crumb, nav.gp__crumb'))
    .filter((n) => !n.matches('.crumb--row') && !n.closest('dialog'));
  if (!navs.length) return;
  const dir = main.querySelector<HTMLElement>('.w1-dir');   // the desktop «dir» bar above the footer: the moved crumb replaces it on phones
  const marks = navs.map((n) => { const c = document.createComment('crumb'); n.before(c); return c; });
  const box = document.createElement('div');
  box.className = 'm-crumbs';
  const place = () => {
    if (PHONE.matches) {
      navs.forEach((n) => box.append(n));
      main.append(box);
      dir?.style.setProperty('display', 'none', 'important');
    } else {
      navs.forEach((n, i) => marks[i].after(n));
      box.remove();
      dir?.style.removeProperty('display');
    }
  };
  place();
  PHONE.addEventListener?.('change', place);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

export {};   // a module: its names stay its own
