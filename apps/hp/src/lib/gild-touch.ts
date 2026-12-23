// The gilded «PRO» edge turns on every device (Sergei 2026-12-01: first «в мобильной версии все кнопки ПРО должны иметь
// анимацию которая работает на пк при онховере», then «все кнопки про должны делать анимацию везде»). The brass gradient
// of the edge turns one lap when the button comes into view, on touch, and on mouse hover. Every gilded edge is found by
// its computed border-image (a conic gradient driven by --gilda), whatever class the page gives it. No motion with
// reduced motion.
const STILL = matchMedia('(prefers-reduced-motion: reduce)');

// #626 — phones only, the site's phone breakpoint (base.css). Sergei 2026-12-22: «делай, но выглядеть должно ровно
// также … можно сделать только на телефоне, для пк можно оставить как есть». A --gilda turn repaints the gradient on the
// main thread every frame (~0.6 s of main thread per lap on a 4× slowed CPU). On a phone, for the length of a lap only,
// the edge's own gradient is drawn once on a layer cut to the same 1 px ring, and the layer turns with
// transform: rotate() — compositor only. Turning a conic gradient about its centre by θ is the same gradient
// «from 315deg + θ», so rotate(0 → 360deg) is exactly --gilda 315 → 675deg. At rest the edge is the untouched
// border-image (no layer in the page). Every --gilda lap on a phone goes this way: the script's lap below, and the CSS
// laps of the pages (hover transitions of .k-gild, the hover animations of the sign-in window), same times, same easing.
// Desktop keeps the --gilda path as it was.
const PHONE = matchMedia('(max-width: 759px)');
const OK = new WeakMap<HTMLElement, boolean>();   // the edge can take the layer (probed once, at idle)
type Layer = { ring: HTMLElement; sq: HTMLElement; prev: [string, string, string]; had: boolean; n: number };
const LAYERS = new Map<HTMLElement, Layer>();
const TURN = new WeakMap<HTMLElement, Animation>();   // the running script lap on a layer
const GLIDE = new WeakMap<HTMLElement, Animation>();  // the running CSS lap (transition / animation) on a layer
const onPhone = () => PHONE.matches && !STILL.matches;
const deg = (v: unknown) => parseFloat(String(v));

// no style attribute left behind where there was none (read it first: Chrome writes a pending inline style back otherwise)
function tidy(el: HTMLElement, had: boolean) {
  if (had || el.style.length) return;
  void el.getAttribute('style');
  el.removeAttribute('style');
}

function probe(el: HTMLElement) {
  if (OK.has(el)) return;
  const cs = getComputedStyle(el);
  const bw = cs.borderTopWidth;
  let ok = bw !== '0px' && cs.borderRightWidth === bw && cs.borderBottomWidth === bw && cs.borderLeftWidth === bw
    && cs.overflowX === 'visible' && cs.overflowY === 'visible'
    && cs.borderImageSlice === '1' && cs.borderImageOutset === '0' && cs.borderImageWidth === '1';
  if (ok) {
    // only edges that --gilda turns (VerifyPhone's own --vgild edge never took the script lap: it stays as it is)
    const had = el.hasAttribute('style'), t = el.style.transition, src = cs.borderImageSource;
    el.style.transition = 'none';
    el.style.setProperty('--gilda', '0deg');
    ok = getComputedStyle(el).borderImageSource !== src;
    el.style.removeProperty('--gilda');
    void getComputedStyle(el).borderImageSource;   // settle at rest with no transition, then give it back
    el.style.transition = t;
    tidy(el, had);
  }
  OK.set(el, ok);
}

// <hp-gld> covers the border box and shows only its ring (kit.css); inside, <hp-gsq>: a square centred on the button,
// large enough to cover it at any angle, painted with the edge's gradient at rest (from 315deg).
function open(el: HTMLElement): Layer {
  let l = LAYERS.get(el);
  if (l) { l.n++; return l; }
  const cs = getComputedStyle(el);
  const bw = cs.borderTopWidth;
  const ring = document.createElement('hp-gld');
  ring.setAttribute('aria-hidden', 'true');
  ring.style.inset = `-${bw}`;
  ring.style.padding = bw;
  const sq = document.createElement('hp-gsq');
  sq.style.backgroundImage = cs.borderImageSource.replace(/from\s+-?[\d.]+deg/, 'from 315deg');
  ring.append(sq);
  const had = el.hasAttribute('style');
  l = { ring, sq, prev: [el.style.position, el.style.borderImage, el.style.borderColor], had, n: 1 };
  if (cs.position === 'static') el.style.position = 'relative';
  el.style.borderImage = 'none';
  el.style.borderColor = 'transparent';
  el.append(ring);
  LAYERS.set(el, l);
  return l;
}

function close(el: HTMLElement) {
  const l = LAYERS.get(el);
  if (!l || --l.n > 0) return;
  l.ring.remove();
  [el.style.position, el.style.borderImage, el.style.borderColor] = l.prev;
  tidy(el, l.had);
  LAYERS.delete(el);
}

// one lap on the layer: --gilda a → b is rotate(a − 315deg → b − 315deg)
function lap(el: HTMLElement, a: number, b: number, timing: KeyframeAnimationOptions, startTime?: CSSNumberish | null) {
  const l = open(el);
  const an = l.sq.animate([{ transform: `rotate(${a - 315}deg)` }, { transform: `rotate(${b - 315}deg)` }], timing);
  if (startTime != null) an.startTime = startTime;
  let done = false;
  const end = () => { if (!done) { done = true; close(el); } };
  an.onfinish = an.oncancel = end;
  return an;
}

function turn(el: Element) {
  if (STILL.matches || (el as any).__gildBusy) return;
  (el as any).__gildBusy = true;
  const h = el as HTMLElement;
  let a: Animation;
  if (onPhone() && OK.get(h)) {
    GLIDE.get(h)?.cancel();   // as before: the script lap is drawn over a CSS lap
    a = lap(h, 315, 675, { duration: 1100, easing: 'ease-in-out' });
    TURN.set(h, a);
  } else {
    a = el.animate([{ '--gilda': '315deg' } as Keyframe, { '--gilda': '675deg' } as Keyframe],
                   { duration: 1100, easing: 'ease-in-out' });
  }
  const free = () => { (el as any).__gildBusy = false; };
  a.addEventListener('finish', free);
  a.addEventListener('cancel', free);
}

// A CSS lap of --gilda on a phone (a hover transition, a hover animation): the same lap on the layer, then the CSS one
// is settled at its end value so it paints nothing. Under a running script lap it is only settled: before, the script
// lap was drawn over it and both end on the same picture.
function glide(e: Event) {
  if (!onPhone()) return;
  const el = e.target as HTMLElement;
  if (!OK.get(el)) return;
  const css = el.getAnimations().find((x) => (e.type === 'transitionrun'
    ? (x as CSSTransition).transitionProperty === '--gilda'
    : (x as CSSAnimation).animationName === (e as AnimationEvent).animationName));
  const fx = css?.effect as KeyframeEffect | null | undefined;
  if (!css || !fx) return;
  const ks = fx.getKeyframes();
  const k0 = ks[0] as any, k1 = ks[ks.length - 1] as any;
  if (!k0 || !k1) return;
  const t = fx.getTiming();
  const span = (Number(t.duration) || 0) * (Number(t.iterations) || 1);
  let a = deg(k0['--gilda']), b = deg(k1['--gilda']);
  if (e.type === 'animationstart') {
    // Chrome leaves custom properties out of a CSS animation's keyframes: read the two ends off the element itself
    const at = css.currentTime, fill = t.fill;
    fx.updateTiming({ fill: 'both' });
    css.currentTime = 0; a = deg(getComputedStyle(el).getPropertyValue('--gilda'));
    css.currentTime = span; b = deg(getComputedStyle(el).getPropertyValue('--gilda'));
    css.currentTime = at; fx.updateTiming({ fill });
  }
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return;   // not a lap of --gilda: left alone
  const easing = t.easing && t.easing !== 'linear' ? t.easing : (k0.easing || 'linear');
  const startTime = css.startTime;
  const timing: KeyframeAnimationOptions = { duration: Number(t.duration) || 0, delay: t.delay || 0, iterations: Number(t.iterations) || 1, easing };
  if (e.type === 'transitionrun') css.finish(); else css.cancel();
  if (TURN.get(el)?.playState === 'running') return;
  GLIDE.get(el)?.cancel();
  GLIDE.set(el, lap(el, a, b, timing, startTime));
}

function start() {
  if (STILL.matches || !('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') return;
  const gilded = Array.from(document.querySelectorAll<HTMLElement>('a, button, .btn')).filter((el) => {
    const src = getComputedStyle(el).borderImageSource;
    return src.includes('conic-gradient');
  });
  if (!gilded.length) return;
  const ready = () => { if (onPhone()) gilded.forEach(probe); };
  ready();
  PHONE.addEventListener('change', ready);
  document.addEventListener('transitionrun', glide);
  document.addEventListener('animationstart', glide);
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
