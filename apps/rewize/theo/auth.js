// Sign-in and sign-up (auth.js): one dialog for both, loaded with the header on every page.
// Google, Apple, or an email and the 6-digit code we send to it (a password for those who set
// one). Whether the account exists is known only after the code, so nobody can probe emails.
// Signing in ends there. Registering adds a name and a mobile, and the mobile is confirmed
// with a code by SMS (the second step, for new accounts only). Afterwards the user goes where
// they were heading. login.html shows the same steps on a page, for links from emails.
// The codes, the accounts and the providers are asked of RWData.auth (rw-data.js); the session it gives
// is kept in this browser (rw-session). Demo (rw-data.js): no email or SMS is sent and any 6-digit code
// works (000000 shows the error); nikos.athanasiou@example.com has an account, any other email is new;
// "Google" signs in that account, "Apple" starts a new one.

(() => {
  if (window.RWAuth) return;  // loaded twice (login.html has it, the header adds it): run once
  const KEY = 'rw-session';
  const auth = RWData.auth;
  // A panel page, as a link (me.html?as=owner) or an address without .html (Cloudflare Pages: /site/me).
  const PANEL = /^(me|favorites|searches|properties|stats|profile)(\.html|$|[?#])/;
  const page = RWRoute.file();
  // The homepage, as the logo links to it (mix.html here, ./ in the shared artifact).
  const home = () => document.querySelector('#main-header-nav a[alt="Logo Rewize"]')?.getAttribute('href') || 'mix.html';
  // Why the dialog opened, by where the user was going.
  const WHY = {
    'me.html': 'για να δεις τον λογαριασμό σου', 'favorites.html': 'για να δεις τα αγαπημένα σου',
    'searches.html': 'για να δεις τις αναζητήσεις σου', 'properties.html': 'για να δεις τα ακίνητά σου',
    'stats.html': 'για να δεις τα στατιστικά της αγγελίας σου', 'profile.html': 'για να αλλάξεις τα στοιχεία σου',
  };
  const CODES = [['+30', 'Ελλάδα'], ['+357', 'Κύπρος'], ['+49', 'Γερμανία'], ['+44', 'Ηνωμένο Βασίλειο'], ['+359', 'Βουλγαρία'],
    ['+40', 'Ρουμανία'], ['+43', 'Αυστρία'], ['+33', 'Γαλλία'], ['+39', 'Ιταλία'], ['+1', 'ΗΠΑ / Καναδάς']];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const write = (s) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private window */ } };
  const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
  // Greek vocative of a first name: Νίκος → Νίκο, Γιάννης → Γιάννη, Θανάσης → Θανάση, Λουκάς → Λουκά.
  const vocative = (n) => n.replace(/ος$/, 'ο').replace(/ός$/, 'ό').replace(/ης$/, 'η').replace(/ής$/, 'ή').replace(/ας$/, 'α').replace(/άς$/, 'ά');

  // Signing out: the local session goes, and RWData hears it (a backend ends its own session).
  const signOut = () => { write(null); RWData.changed('rw-session', null); return auth.signOut().catch(() => {}); };
  const FAILED = 'Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.';
  // A code that isn't right, by what RWData said (sms: the code came by SMS).
  const codeError = (r, sms) => (r.error === 'expired' ? 'Ο κωδικός έληξε. Ζήτα νέο.'
    : r.error === 'too_many' ? 'Πολλές λάθος προσπάθειες. Ζήτα νέο κωδικό.'
      : r.error !== 'wrong_code' ? FAILED
        : sms ? 'Ο κωδικός δεν είναι σωστός. Δες ξανά το SMS ή ζήτα νέο.' : 'Ο κωδικός δεν είναι σωστός. Δες ξανά το email ή ζήτα νέο.');

  // The panel is the signed-in part of the site: its demo pages count as signed in (the demo only).
  // Not inside the iOS app: there the session comes only from the app.
  if (!RWData.live && RWData.demo && PANEL.test(page) && !read() && !window.RWApp?.on) write({ ...RWData.demo.account, via: 'demo', at: new Date().toISOString() });

  const G = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2.1-2 3.2-4.8 3.2-8.2z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.4-2.7l-3.6-2.8c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 14c-.2-.7-.4-1.4-.4-2.1s.1-1.4.4-2.1V7H2a11 11 0 0 0 0 9.9L5.7 14z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2 7l3.7 2.9C6.6 7.3 9.1 5.4 12 5.4z"/></svg>';
  const A = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.2-2.8.8-3.5.8-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.2.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.2.9-1.3 1.3-2.5 1.3-2.6 0 0-2.5-1-2.5-3.7zM14.1 5.8c.6-.8 1.1-1.8 1-2.8-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.7-1 2.7 1 .1 2-.5 2.7-1.3z"/></svg>';
  const USER = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
  const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18h3"/></svg>';
  const MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>';

  let st = {};          // the flow: step, email, next, reason, isNew, name, provider
  let host = null;      // the element the steps render into (dialog card or the login page's card)
  let dialog = null;
  let timer = null;

  // ---------- Steps ----------

  function render() {
    clearInterval(timer);
    const s = st.step;
    host.innerHTML = s === 'start' ? startHtml() : s === 'code' ? codeHtml() : s === 'password' ? passwordHtml() : s === 'sms' ? smsHtml() : detailsHtml();
    host.querySelector('[data-focus]')?.focus();
    if (s === 'code' || s === 'sms') countdown(30);
  }

  function head(icon, title, lead) {
    return `<div class="au-head"><span class="au-icon">${icon}</span><h2 id="au-title">${title}</h2>${lead ? `<p>${lead}</p>` : ''}</div>`;
  }
  const demo = (t) => (RWData.live ? '' : `<p class="au-demo">${t}</p>`);
  const back = (to, label) => `<button class="au-back" type="button" data-go="${to}">← ${label}</button>`;

  function startHtml() {
    return `${head(USER, 'Μπες στη ReWize', st.reason ? `Χρειάζεται λογαριασμός ${esc(st.reason)}. Με τον ίδιο τρόπο είτε έχεις είτε όχι.` : 'Με τον ίδιο τρόπο είτε έχεις λογαριασμό είτε όχι.')}
      <div class="au-providers">
        <button class="au-provider" type="button" data-provider="google">${G}Συνέχεια με Google</button>
        <button class="au-provider" type="button" data-provider="apple">${A}Συνέχεια με Apple</button>
      </div>
      <div class="au-or"><span>ή με email</span></div>
      <form class="au-form" data-form="email" novalidate>
        <label class="au-label" for="au-email">Email</label>
        <input class="au-input" id="au-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="το email σου" value="${esc(st.email || '')}" data-focus aria-describedby="au-email-err">
        <p class="au-error" id="au-email-err" role="alert" hidden></p>
        <button class="au-btn" type="submit">Συνέχεια</button>
      </form>
      <p class="au-fine">Συνεχίζοντας αποδέχεσαι τους <a href="https://rewize.com/oroi-kai-proupotheseis" target="_blank" rel="noopener">Όρους</a> και την <a href="https://rewize.com/politiki-aporritou" target="_blank" rel="noopener">Πολιτική απορρήτου</a>.</p>
      ${demo('Παράδειγμα: δεν στέλνεται email. Το nikos.athanasiou@example.com έχει λογαριασμό, κάθε άλλο είναι νέο. Το Google μπαίνει σε αυτόν τον λογαριασμό, το Apple ανοίγει νέο.')}`;
  }

  function codeHtml() {
    return `${back('start', 'Άλλο email')}
      ${head(MAIL, 'Δες το email σου', `Στείλαμε κωδικό 6 ψηφίων στο<br><b>${esc(st.email)}</b><br>Ισχύει 10 λεπτά.`)}
      <form class="au-form" data-form="code" novalidate>
        <label class="au-label sr-only" for="au-code">Κωδικός 6 ψηφίων</label>
        <input class="au-code" id="au-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="••••••" data-focus aria-describedby="au-code-err">
        <p class="au-error" id="au-code-err" role="alert" hidden></p>
        <button class="au-btn" type="submit">Είσοδος</button>
      </form>
      <div class="au-links">
        <button type="button" data-resend disabled>Ξαναστείλε τον κωδικό <span data-left></span></button>
        <button type="button" data-go="password">Έχω password</button>
      </div>
      ${demo('Παράδειγμα: γράψε όποιον κωδικό 6 ψηφίων θέλεις. Το 000000 δείχνει πώς φαίνεται ένα λάθος.')}`;
  }

  function passwordHtml() {
    return `${back('code', 'Με κωδικό στο email')}
      ${head(USER, 'Είσοδος με password', esc(st.email))}
      <form class="au-form" data-form="password" novalidate>
        <label class="au-label" for="au-pass">Password</label>
        <div class="au-pass"><input class="au-input" id="au-pass" name="password" type="password" autocomplete="current-password" data-focus aria-describedby="au-pass-err"><button type="button" data-show aria-label="Εμφάνιση password">Εμφάνιση</button></div>
        <p class="au-error" id="au-pass-err" role="alert" hidden></p>
        <button class="au-btn" type="submit">Είσοδος</button>
      </form>
      <div class="au-links"><button type="button" data-go="code">Ξέχασες το password; Στείλε μου κωδικό</button></div>`;
  }

  function detailsHtml() {
    const p = st.pending || {};
    const opts = CODES.map(([c, n]) => `<option value="${c}"${c === p.cc ? ' selected' : ''}>${c} ${esc(n)}</option>`).join('');
    const via = st.provider === 'apple' ? 'Apple' : st.provider === 'google' ? 'Google' : '';
    return `${head(USER, 'Καλώς ήρθες!', `${via ? `Μπήκες με ${via}. ` : 'Το email σου επιβεβαιώθηκε. '}Δύο στοιχεία ακόμη: το όνομά σου, και ένα κινητό για να σε βρίσκει ο σύμβουλος όταν ζητήσεις υπόδειξη. Θα το επιβεβαιώσουμε με SMS.`)}
      <form class="au-form" data-form="details" novalidate>
        <label class="au-label" for="au-name">Όνομα και επώνυμο</label>
        <input class="au-input" id="au-name" name="name" autocomplete="name" value="${esc(p.name || st.name || '')}" ${p.name || st.name ? '' : 'data-focus'} aria-describedby="au-name-err">
        <p class="au-error" id="au-name-err" role="alert" hidden></p>
        <label class="au-label" for="au-mobile">Κινητό</label>
        <div class="au-tel"><select name="cc" aria-label="Κωδικός χώρας">${opts}</select><input id="au-mobile" name="mobile" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="690 000 0000" value="${esc(p.digits || '')}" ${p.name || st.name ? 'data-focus' : ''} aria-describedby="au-mobile-err"></div>
        <p class="au-error" id="au-mobile-err" role="alert" hidden></p>
        <label class="au-check"><input type="checkbox" name="news"${p.news ? ' checked' : ''}><span>Στείλτε μου νέα και άρθρα, το πολύ μία φορά τον μήνα</span></label>
        <button class="au-btn" type="submit">Συνέχεια</button>
      </form>
      <p class="au-fine">Το κινητό το βλέπει μόνο ο σύμβουλός σου. Δεν το δείχνουμε πουθενά και δεν το δίνουμε σε κανέναν.</p>`;
  }

  // Registering only: the mobile is confirmed with a code by SMS before the account is made.
  function smsHtml() {
    return `${back('details', 'Άλλος αριθμός')}
      ${head(PHONE, 'Επιβεβαίωσε το κινητό σου', `Στείλαμε κωδικό 6 ψηφίων με SMS στο<br><b>${esc(st.pending.mobile)}</b>`)}
      <form class="au-form" data-form="sms" novalidate>
        <label class="au-label sr-only" for="au-sms">Κωδικός από το SMS</label>
        <input class="au-code" id="au-sms" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="••••••" data-focus aria-describedby="au-sms-err">
        <p class="au-error" id="au-sms-err" role="alert" hidden></p>
        <button class="au-btn" type="submit">Δημιουργία λογαριασμού</button>
      </form>
      <div class="au-links"><button type="button" data-resend disabled>Ξαναστείλε το SMS <span data-left></span></button></div>
      ${demo('Παράδειγμα: δεν στέλνεται SMS. Γράψε όποιον κωδικό 6 ψηφίων θέλεις (το 000000 δείχνει το λάθος).')}`;
  }

  function countdown(sec) {
    const btn = host.querySelector('[data-resend]');
    const left = host.querySelector('[data-left]');
    let n = sec;
    const tick = () => {
      btn.disabled = n > 0;
      left.textContent = n > 0 ? `(σε ${n}″)` : '';
      if (n-- <= 0) clearInterval(timer);
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  function error(id, text) {
    const el = host.querySelector(`#${id}`);
    const input = host.querySelector(`[aria-describedby="${id}"]`);
    el.textContent = text || '';
    el.hidden = !text;
    if (input) input.setAttribute('aria-invalid', String(!!text));
    if (text && input) input.focus();
    return !text;
  }

  // A Greek mobile is 10 digits from 69; elsewhere 6 to 14 digits.
  function mobileError(cc, raw) {
    const d = raw.replace(/\D/g, '');
    if (!d) return 'Γράψε το κινητό σου.';
    if (cc === '+30') return /^69\d{8}$/.test(d) ? '' : 'Το κινητό έχει 10 ψηφία και ξεκινά από 69.';
    return d.length >= 6 && d.length <= 14 ? '' : 'Έλεγξε τον αριθμό: 6 έως 14 ψηφία, χωρίς τον κωδικό χώρας.';
  }
  const groupGr = (d) => d.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3');

  // ---------- Events ----------

  function wire(root) {
    root.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { st.step = go.dataset.go; render(); return; }
      const prov = e.target.closest('[data-provider]');
      if (prov) { provider(prov); return; }
      if (e.target.closest('[data-resend]')) {
        if (st.step === 'sms') auth.completeStart(startOf(st.pending)); else auth.requestCode({ identifier: st.email, intent: 'resend', name: st.name || '' });
        countdown(30);
        toast(st.step === 'sms' ? `Στείλαμε νέο SMS στο ${st.pending.mobile}.` : `Στείλαμε νέο κωδικό στο ${st.email}.`);
        return;
      }
      const show = e.target.closest('[data-show]');
      if (show) {
        const i = host.querySelector('#au-pass');
        i.type = i.type === 'password' ? 'text' : 'password';
        show.textContent = i.type === 'password' ? 'Εμφάνιση' : 'Απόκρυψη';
      }
    });
    root.addEventListener('input', (e) => {
      if (e.target.id === 'au-code' || e.target.id === 'au-sms') {
        e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
        error(`${e.target.id}-err`, '');
        if (e.target.value.length === 6) e.target.form.requestSubmit();  // a pasted or autofilled code goes on by itself
      }
    });
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const kind = f.dataset.form;
      if (kind === 'email') {
        const email = f.email.value.trim().toLowerCase();
        if (!error('au-email-err', !email ? 'Γράψε το email σου.' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? 'Έλεγξε το email: λείπει κάτι (π.χ. το @ ή η κατάληξη).' : '')) return;
        auth.requestCode({ identifier: email, intent: 'signin', name: '' }).then((r) => {
          if (!r.ok) { error('au-email-err', FAILED); return; }
          st = { ...st, email, provider: 'email', step: 'code' };
          render();
        }, () => error('au-email-err', FAILED));
      } else if (kind === 'code') {
        const code = f.code.value;
        if (!error('au-code-err', code.length < 6 ? 'Ο κωδικός έχει 6 ψηφία.' : '')) return;
        auth.verifyCode({ identifier: st.email, code, intent: 'signin' }).then((r) => {
          if (!r.ok) { error('au-code-err', codeError(r)); return; }
          verified(r);
        }, () => error('au-code-err', FAILED));
      } else if (kind === 'password') {
        const pass = f.password.value;
        if (!error('au-pass-err', pass ? '' : 'Γράψε το password σου.')) return;
        auth.password({ email: st.email, password: pass }).then((r) => {
          if (r.ok) { verified(r); return; }
          if (r.error === 'no_password') {  // no password on this email: the code is the way in
            auth.requestCode({ identifier: st.email, intent: 'password_fallback', name: '' });
            st.step = 'code';
            render();
            toast('Αυτό το email δεν έχει password. Σου στείλαμε κωδικό.');
            return;
          }
          error('au-pass-err', r.error === 'wrong_password' ? 'Το password δεν είναι σωστό.' : FAILED);
        }, () => error('au-pass-err', FAILED));
      } else if (kind === 'details') {
        const name = f.name.value.trim().replace(/\s+/g, ' ');
        const okName = error('au-name-err', name.length < 2 ? 'Γράψε το όνομά σου.' : '');
        const merr = mobileError(f.cc.value, f.mobile.value);
        const okMobile = error('au-mobile-err', merr);
        if (!okName) f.name.focus();
        if (!okName || !okMobile) return;
        const d = f.mobile.value.replace(/\D/g, '');
        const pending = { name, email: st.email, mobile: `${f.cc.value} ${f.cc.value === '+30' ? groupGr(d) : d}`, digits: f.mobile.value, cc: f.cc.value, news: f.news.checked };
        auth.completeStart(startOf(pending)).then((r) => {
          if (!r.ok) { error('au-mobile-err', FAILED); return; }
          st.pending = pending;
          st.step = 'sms';
          render();
        }, () => error('au-mobile-err', FAILED));
      } else if (kind === 'sms') {
        const code = f.code.value;
        if (!error('au-sms-err', code.length < 6 ? 'Ο κωδικός έχει 6 ψηφία.' : '')) return;
        auth.completeVerify({ code }).then((r) => {
          if (!r.ok) { error('au-sms-err', codeError(r, true)); return; }
          done(r.session);
        }, () => error('au-sms-err', FAILED));
      }
    });
  }
  // What RWData.auth.completeStart is given: the new account's name and mobile (and the email it was proven with).
  const startOf = (p) => ({ name: p.name, mobile: p.mobile, news: p.news, email: p.email, provider: st.provider || 'email' });

  function provider(btn) {
    const which = btn.dataset.provider;
    btn.disabled = true;
    btn.classList.add('is-busy');
    const failed = () => { btn.disabled = false; btn.classList.remove('is-busy'); toast(FAILED); };
    auth.provider(which).then((r) => {
      if (!r.ok) { failed(); return; }
      st.provider = which;
      if (r.session) { st.email = r.session.email; verified(r); return; }
      st = { ...st, email: r.profile?.email || '', name: RWI18n.t(r.profile?.name || ''), step: 'details' };
      render();
    }, failed);
  }

  // The email is proven: an existing account is in (RWData gave its session); a new one gives its name and mobile.
  function verified(r) {
    if (r.session) { done(r.session); return; }
    st.step = 'details';
    render();
  }

  function done(user) {
    const s = { ...user, via: st.provider || 'email', at: new Date().toISOString() };
    write(s);
    const next = st.next;
    const onDone = st.onDone;
    close();
    header();
    const hi = RWI18n.lang === 'en' ? RWI18n.t(firstName(s.name)) : vocative(firstName(s.name));
    if (next) { location.href = next; return; }
    if (onDone) onDone(s);
    toast(s.fresh ? 'Ο λογαριασμός σου είναι έτοιμος, {name}.' : 'Καλώς ήρθες ξανά, {name}.', s.fresh ? ['Ο λογαριασμός μου', 'me.html'] : null, hi);
  }

  // ---------- Dialog, page, toast ----------

  function open(opts = {}) {
    st = { step: 'start', next: opts.next || '', reason: opts.reason || WHY[(opts.next || '').split('?')[0]] || '', onDone: opts.onDone };
    // Inside the iOS app sign-in is native: the app signs in, writes the session, then calls
    // RWAuth.appSignedIn() (which goes on as done() would), or reloads the page.
    if (window.RWApp?.post({ type: 'signIn', reason: st.reason, next: st.next })) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'au';
      dialog.setAttribute('aria-labelledby', 'au-title');
      dialog.innerHTML = '<div class="au-card"><button class="au-x" type="button" aria-label="Κλείσιμο">×</button><div class="au-body"></div></div>';
      document.body.appendChild(dialog);
      dialog.querySelector('.au-x').addEventListener('click', close);
      dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });  // a click on the backdrop
      dialog.addEventListener('close', () => clearInterval(timer));
      wire(dialog);
    }
    host = dialog.querySelector('.au-body');
    dialog.showModal();
    render();
  }

  function close() {
    clearInterval(timer);
    if (dialog?.open) dialog.close();
  }

  // A {name} in the text is the user's name: it is put in after translation, as it is.
  function toast(text, link, name) {
    let t = document.querySelector('.au-toast');
    if (!t) { t = document.createElement('div'); t.className = 'au-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    const said = esc(RWI18n.t(text)).replace('{name}', `<span translate="no">${esc(name)}</span>`);
    t.innerHTML = `<span>${said}</span>${link ? `<a href="${link[1]}">${esc(link[0])}</a>` : ''}`;
    t.hidden = false;
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { t.hidden = true; }, 5000);
  }

  // login.html: the same steps in the page; signed in already, it says so.
  function mountPage() {
    const el = document.getElementById('auth-page');
    if (!el) return;
    const next = RWRoute.param('next') || '';
    const s = read();
    if (s) {
      el.innerHTML = `${head(USER, `Έχεις ήδη μπει, ${esc(vocative(firstName(s.name)))}`, esc(s.email))}
        <a class="au-btn" href="${esc(next || 'me.html')}">${next ? 'Συνέχεια' : 'Ο λογαριασμός μου'}</a>
        <div class="au-links"><button type="button" data-signout>Δεν είμαι εγώ: αποσύνδεση</button></div>`;
      el.querySelector('[data-signout]').addEventListener('click', () => { signOut().then(() => location.reload()); });
      return;
    }
    host = el;
    st = { step: 'start', next: next || 'me.html', reason: WHY[next.split('?')[0]] || '' };
    wire(el);
    render();
  }

  // ---------- Header: the user menu knows whether you are in ----------

  function header() {
    const menu = document.getElementById('rw-user-menu');
    if (!menu) return;
    const s = read();
    const btn = [...menu.querySelectorAll('a')].find((a) => /Σύνδεση|Αποσύνδεση/.test(a.textContent));
    if (btn) {
      btn.textContent = s ? 'Αποσύνδεση' : 'Σύνδεση';
      btn.setAttribute('href', s ? home() : 'login.html');
      btn.dataset.auth = s ? 'out' : 'in';
    }
    let who = menu.querySelector('.au-who');
    if (s && !who) { who = document.createElement('div'); who.className = 'au-who'; menu.prepend(who); }
    if (who) { who.hidden = !s; if (s) who.innerHTML = `<b>${esc(s.name)}</b><span>${esc(s.email)}</span>`; }
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('#rw-user-menu a, a[data-needs-account]');
    if (!a || e.metaKey || e.ctrlKey) return;
    const href = a.getAttribute('href') || '';
    if (a.dataset.auth === 'out') { e.preventDefault(); signOut().then(() => { location.href = home(); }); return; }
    if (a.dataset.auth === 'in') { e.preventDefault(); document.getElementById('rw-user-menu').hidden = true; open(); return; }
    // A panel page while signed out: sign in first, then go there.
    if (PANEL.test(href) && !read()) { e.preventDefault(); document.getElementById('rw-user-menu').hidden = true; open({ next: href }); }
  }, true);

  header();
  mountPage();
  // The iOS app signed the user in (rw-session written): go where they were heading, or finish what they started.
  function appSignedIn() {
    const s = read();
    header();
    if (!s) return;
    if (st.next) { location.href = st.next; return; }
    const onDone = st.onDone;
    st = {};
    onDone?.(s);
  }

  window.RWAuth = { open, session: read, signOut: () => { signOut(); header(); }, appSignedIn };
})();
