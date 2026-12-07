// ═══════════════════════════════════════════════════════════════════════════════════════════════════
// Forms → the server; a guest confirms the mobile first (sites#480, Sergei 2026-12-07).
//
// `postVerified` posts the form. When the server answers 401 {code:'verify'} (a guest) or {code:'verify_add'} (a member
// without a phone), it opens the confirm-the-mobile window (components/VerifyPhone.astro) with the phone and name
// already typed in the form. After a correct code the same body is posted once more and goes through.
//
// Closing the window sends nothing and stores nothing on our servers (Sergei: «если не верифицировал — не сохраняем»).
// The form keeps a draft in THIS browser only (localStorage, 7 days, cleared after a successful send), so the visitor
// who comes back finds the fields filled and only has to confirm the code.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════

export type VerifyOpts = { phone?: string; first?: string; last?: string; name?: string; add?: boolean };
export type VerifyResult = 'ok' | 'closed' | 'change';
export type Posted = { state: 'sent' | 'closed' | 'change' | 'error'; status: number; json: any };

const ask = (o: VerifyOpts): Promise<VerifyResult> => {
  const f = (window as unknown as { __hpVerify?: (o: VerifyOpts) => Promise<VerifyResult> }).__hpVerify;
  return f ? f(o) : Promise.resolve('closed');
};

async function once(url: string, body: unknown): Promise<{ status: number; json: any }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  } catch { return { status: 0, json: { ok: false, code: 'offline' } }; }
}

const needsVerify = (r: { status: number; json: any }) => r.status === 401 && (r.json?.code === 'verify' || r.json?.code === 'verify_add');

export async function postVerified(url: string, body: Record<string, unknown>, o: VerifyOpts & { form?: HTMLFormElement | null }): Promise<Posted> {
  let r = await once(url, body);
  if (needsVerify(r)) {
    const got = await ask({ ...o, add: r.json.code === 'verify_add' });
    if (got !== 'ok') {
      if (o.form) saveDraft(o.form);
      return { state: got, status: r.status, json: r.json };
    }
    r = await once(url, body);
  }
  const ok = r.status >= 200 && r.status < 300 && r.json?.ok !== false;
  if (ok && o.form) clearDraft(o.form);
  return { state: ok ? 'sent' : 'error', status: r.status, json: r.json };
}

// ── the draft, in this browser only ──────────────────────────────────────────────────────────────────
const KEEP = 7 * 864e5;
const SKIP = new Set(['website', 't', 'propertyId', 'lang', 'source']);
const keyOf = (f: HTMLFormElement) =>
  `hp:draft:${location.pathname}:${f.id || [f.className.split(' ')[0], f.dataset.source ?? '', f.hasAttribute('data-in-pop') ? 'pop' : ''].join(':')}`;
const fields = (f: HTMLFormElement) => [...f.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]')]
  .filter((x) => !SKIP.has(x.name) && x.type !== 'hidden' && x.type !== 'radio' && x.type !== 'checkbox' && !x.readOnly);

export function saveDraft(f: HTMLFormElement) {
  try {
    const v: Record<string, string> = {};
    for (const x of fields(f)) if (x.value.trim()) v[x.name] = x.value;
    localStorage.setItem(keyOf(f), JSON.stringify({ at: Date.now(), v }));
  } catch { /* private window or blocked storage: nothing kept */ }
}
export function clearDraft(f: HTMLFormElement) { try { localStorage.removeItem(keyOf(f)); } catch { /* nothing */ } }
export function restoreDraft(f: HTMLFormElement) {
  try {
    const raw = localStorage.getItem(keyOf(f));
    if (!raw) return;
    const d = JSON.parse(raw) as { at: number; v: Record<string, string> };
    if (!d?.at || Date.now() - d.at > KEEP) { localStorage.removeItem(keyOf(f)); return; }
    for (const x of fields(f)) if (!x.value && d.v[x.name]) x.value = d.v[x.name];
  } catch { /* nothing */ }
}
