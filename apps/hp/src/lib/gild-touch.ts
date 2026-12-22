// The gilded «PRO» edge turns on every device (Sergei 2026-12-01: first «в мобильной версии все кнопки ПРО должны иметь
// анимацию которая работает на пк при онховере», then «все кнопки про должны делать анимацию везде»). The brass gradient
// of the edge turns one lap when the button comes into view, on touch, and on mouse hover. Every gilded edge is found by
// its computed border-image (a conic gradient driven by --gilda), whatever class the page gives it. No motion with
// reduced motion.
const STILL = matchMedia('(prefers-reduced-motion: reduce)');

function turn(el: Element) {
  if (STILL.matches || (el as any).__gildBusy) return;
  (el as any).__gildBusy = true;
  const a = el.animate([{ '--gilda': '315deg' } as Keyframe, { '--gilda': '675deg' } as Keyframe],
                       { duration: 1100, easing: 'ease-in-out' });
  a.onfinish = a.oncancel = () => { (el as any).__gildBusy = false; };
}

function start() {
  if (STILL.matches || !('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') return;
  const gilded = Array.from(document.querySelectorAll<HTMLElement>('a, button, .btn')).filter((el) => {
    const src = getComputedStyle(el).borderImageSource;
    return src.includes('conic-gradient');
  });
  if (!gilded.length) return;
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) turn(e.target); });
  }, { threshold: 0.9 });
  gilded.forEach((el) => {
    io.observe(el);
    el.addEventListener('pointerdown', () => turn(el), { passive: true });
    el.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse') turn(el); });
  });
}

// #607: after the page has loaded, when the main thread is idle. A --gilda turn cannot run on the compositor: it
// repaints every frame on the main thread, and at DOMContentLoaded it ran (on the header's PRO button, in view on
// every page) while the page was still parsing and laying out — most of the list's and property page's motion cost.
// The scan for edges (getComputedStyle on every link and button) moves out of the load too. Same edges, same turn.
const later = () => ('requestIdleCallback' in window ? requestIdleCallback(() => start(), { timeout: 1000 }) : setTimeout(start, 200));
if (document.readyState === 'complete') later();
else window.addEventListener('load', later, { once: true });

export {};   // a module: its names stay its own
