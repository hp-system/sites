// App-like windows (Sergei 2026-12-01): a finger closes a window the way it came in.
//   side   → swipe it back towards its edge (right; left in Hebrew)
//   bottom / center on phones → pull it down (only when its content is scrolled to the top)
// Touch only — a mouse never drags a window. The motion itself is CSS (base.css, dialog[data-sheet]).
const PHONE = matchMedia('(max-width: 759px)');
const CLOSE_AT = 80;      // px pulled, or
const FLICK = 0.5;        // px per ms at release

function scrolledDown(from: Element | null, stop: Element): boolean {
  for (let el = from; el && el !== stop.parentElement; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return true;
  }
  return false;
}

document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) return;
  const t0 = e.target as Element | null;
  const d = t0?.closest?.('dialog[data-sheet][open]') as HTMLDialogElement | null;
  if (!d) return;
  const kind = d.dataset.sheet;
  const axis = kind === 'side' ? 'x' : PHONE.matches ? 'y' : null;
  if (!axis) return;
  if (t0?.closest('input, textarea, select, [type=range], iframe')) return;
  const rtl = document.documentElement.dir === 'rtl';
  const x0 = e.touches[0].clientX, y0 = e.touches[0].clientY, time0 = performance.now();
  let drag = false, off = 0;

  const move = (ev: TouchEvent) => {
    const dx = ev.touches[0].clientX - x0, dy = ev.touches[0].clientY - y0;
    if (!drag) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      const ok = axis === 'x'
        ? Math.abs(dx) > Math.abs(dy) * 1.2 && (rtl ? dx < 0 : dx > 0)
        : dy > 0 && dy > Math.abs(dx) * 1.2 && !scrolledDown(t0, d);
      if (!ok) { end(); return; }
      drag = true;
      d.style.transition = 'none';
    }
    ev.preventDefault();
    off = Math.max(0, axis === 'x' ? (rtl ? -dx : dx) : dy);
    d.style.translate = axis === 'x' ? `${rtl ? -off : off}px 0` : `0 ${off}px`;
  };
  const up = () => {
    const was = drag; end();
    if (!was) return;
    d.style.transition = '';
    const v = off / Math.max(1, performance.now() - time0);
    // clearing the inline value lets the CSS carry the window on: out (closed) or back (open)
    requestAnimationFrame(() => { d.style.translate = ''; if (off > CLOSE_AT || v > FLICK) d.close(); });
  };
  const end = () => {
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', up);
    document.removeEventListener('touchcancel', up);
  };
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', up);
  document.addEventListener('touchcancel', up);
}, { passive: true });
