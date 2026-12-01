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

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

export {};   // a module: its names stay its own
