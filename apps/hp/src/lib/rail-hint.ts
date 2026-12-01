// «You can swipe this» on touch screens (Sergei 2026-12-01 «анимация что можно скролить горизонтально не работает на
// горизонтальных скролах, например на главной New properties»). Every sideways rail of the page — any element that
// scrolls on x and holds more than it shows — nudges its first cards sideways and back once, when it is fully in view
// and the visitor has started to scroll (a nudge during the page load went unseen). Once per rail per page view.
// Touch screens only (a mouse has the arrows and the dashes); none with reduced motion.
const TOUCH = matchMedia('(hover: none)');
const STILL = matchMedia('(prefers-reduced-motion: reduce)');

function rails(): HTMLElement[] {
  const out: HTMLElement[] = [];
  document.querySelectorAll<HTMLElement>('main *, footer *').forEach((el) => {
    if (el.closest('dialog, [hidden]') || el.children.length < 1) return;
    const ox = getComputedStyle(el).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 24) out.push(el);
  });
  return out.filter((el) => !out.some((o) => o !== el && o.contains(el)));   // the outer rail only
}

function nudge(rail: HTMLElement) {
  const rtl = getComputedStyle(rail).direction === 'rtl';
  const dx = rtl ? 56 : -56;
  // cards straight in the rail nudge one by one; a rail with one track inside nudges the track
  const items = rail.children.length === 1 ? [rail.children[0]] : Array.from(rail.children).slice(0, 3);
  items.forEach((c) => (c as HTMLElement).animate(
    [{ translate: '0 0' }, { translate: `${dx}px 0`, offset: 0.45 }, { translate: '0 0' }],
    { duration: 1100, easing: 'cubic-bezier(.4,0,.2,1)' }));
}

function start() {
  if (!TOUCH.matches || STILL.matches || !('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') return;
  const list = rails();
  if (!list.length) return;
  let scrolled = false;
  const waiting = new Set<HTMLElement>();
  const done = new WeakSet<HTMLElement>();
  const fire = (r: HTMLElement) => {
    if (done.has(r)) return;
    done.add(r); io.unobserve(r);
    window.setTimeout(() => { if (r.scrollLeft === 0) nudge(r); }, 350);   // not when the visitor already moved it
  };
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => {
      const r = e.target as HTMLElement;
      if (!e.isIntersecting) { waiting.delete(r); return; }
      if (scrolled) fire(r); else waiting.add(r);
    });
  }, { threshold: 0.85 });
  list.forEach((r) => io.observe(r));
  window.addEventListener('scroll', () => {
    if (scrolled) return;
    scrolled = true;
    waiting.forEach(fire);
  }, { passive: true, once: true });
}

if (document.readyState === 'complete') start();
else window.addEventListener('load', start, { once: true });

export {};   // a module: its names stay its own
