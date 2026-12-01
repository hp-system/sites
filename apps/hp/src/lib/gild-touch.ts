// The gilded «PRO» edge on touch screens (Sergei 2026-12-01 «в мобильной версии все кнопки ПРО должны иметь анимацию
// которая работает на пк при онховере»). On desktop the brass gradient of the edge turns one lap on hover
// (kit.css .k-gild and the page variants). A phone has no hover, so the same lap plays when the button comes
// into view, and again when it is touched. Every gilded edge is found by its computed border-image (a conic
// gradient driven by --gilda), whatever class the page gives it. No motion with reduced motion.
const TOUCH = matchMedia('(hover: none)');
const STILL = matchMedia('(prefers-reduced-motion: reduce)');

function turn(el: Element) {
  if (STILL.matches || (el as any).__gildBusy) return;
  (el as any).__gildBusy = true;
  const a = el.animate([{ '--gilda': '315deg' } as Keyframe, { '--gilda': '675deg' } as Keyframe],
                       { duration: 1100, easing: 'ease-in-out' });
  a.onfinish = a.oncancel = () => { (el as any).__gildBusy = false; };
}

function start() {
  if (!TOUCH.matches || STILL.matches || !('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') return;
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
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

export {};   // a module: its names stay its own
