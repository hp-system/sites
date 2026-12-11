// The chat button on every page (Theo, 2026-11-12). app.js loads this file and chat.css on every page.
//
// Visitors write at once, no account needed, and the ReWize AI assistant answers, 24/7. The window says
// plainly that an AI answers (EU AI Act, art. 50). When a person is needed (a viewing, an offer, what the
// assistant can't answer) the conversation passes to an agent. After the first answer the assistant asks
// for the mobile, confirmed with an SMS code: the agent's reply then reaches the visitor by SMS.
// Desktop: a QR at the top, "continue the conversation from your phone" (production: a universal link
// that opens the conversation in the ReWize app, or the App Store when the app isn't there). Phones: a
// button instead of the QR.
// Signed in with an agent: the button opens the conversation with the agent (a person; no assistant), as
// the account Overview does. On me.html it takes you to the Overview's own chat. Inside the iOS app it
// doesn't show (the app has its own chat).
//
// Prototype: the assistant's answers are written here by topic, the SMS code is any 6 digits (000000 is
// the wrong one), and the conversation is kept in this browser (localStorage rw-chat).

(() => {
  if (window.RWChat || document.documentElement.classList.contains('rw-app')) return;
  const KEY = 'rw-chat';
  const PREVIEW = 'https://rewize-preview.pages.dev/site/mix.html';   // production: https://rewize.com/chat?c=<id>
  const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
  const page = (location.pathname.split('/').pop() || 'mix.html').replace(/\.html$/, '') || 'mix';
  const wide = matchMedia('(min-width: 761px)');
  const t = (s) => window.RWI18n?.t(s) ?? s;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
  const session = () => window.RWAuth?.session() || load('rw-session', null);
  const now = () => new Date().toISOString().slice(0, 16);
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    chat: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"/><path d="M8.5 9.5h7M8.5 12.5h4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    send: '<path d="M4 12 20 4l-5 16-3-7z"/><path d="m12 13 8-9"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  };

  // ---------- The conversation (this browser) ----------
  let st = load(KEY, null);
  if (!st || !st.id) st = { id: Math.random().toString(36).slice(2, 10), msgs: [], step: '', mobile: '' };
  const save = () => keep(KEY, st);

  // The listing on a property page: the assistant knows what you are looking at.
  const listing = () => {
    if (page !== 'property') return null;
    const id = new URLSearchParams(location.search).get('id') || document.querySelector('.pp-id')?.textContent.match(/\d+/)?.[0];
    return id ? { id, title: document.querySelector('#pp-head h1')?.textContent.trim() || '' } : null;
  };

  function greeting() {
    const l = listing();
    return l
      ? `Γεια σου! Είμαι ο ψηφιακός βοηθός της ReWize. Βλέπω ότι κοιτάς το ακίνητο #${l.id}: ρώτα με ό,τι θες γι' αυτό ή για οποιοδήποτε άλλο.`
      : 'Γεια σου! Είμαι ο ψηφιακός βοηθός της ReWize. Ρώτα με για ακίνητα, περιοχές ή τιμές, και όποτε χρειαστεί σε φέρνω σε επαφή με σύμβουλο.';
  }
  const chips = () => (listing()
    ? ['Είναι ακόμα διαθέσιμο;', 'Θέλω να το δω από κοντά', 'Υπάρχουν παρόμοια;']
    : ['Ψάχνω σπίτι', 'Θέλω να πουλήσω', 'Golden Visa', 'Θέλω να μιλήσω με σύμβουλο']);

  // The assistant (demo): an answer by topic, and whether a person takes over.
  function answer(q) {
    const n = (window.RWSearch?.norm || ((s) => s.toLowerCase()))(q);
    const l = listing();
    const link = (href, text) => `<a href="${href}">${text}</a>`;
    if (/ραντεβ|υποδειξ|επισκεψ|απο κοντα|να το δω|δω το|viewing|visit|συμβουλ|ανθρωπ|agent|προσφορ|offer/.test(n)) {
      return { text: `Ευχαρίστως! Αυτό το κανονίζει ένας σύμβουλος της ReWize${l ? ` για το ακίνητο #${l.id}` : ''}. Του πέρασα τη συνομιλία μας και θα σου απαντήσει εδώ.`, human: true };
    }
    if (l && /διαθεσιμ|available|ακομα/.test(n)) return { text: `Ναι, το ακίνητο #${l.id} είναι διαθέσιμο σύμφωνα με τον κατάλογο σήμερα. Θες να κανονίσουμε να το δεις από κοντά;` };
    if (l && /παρομοι|similar|αλλα/.test(n)) return { text: `Στο τέλος της σελίδας, στα «Παρόμοια ακίνητα», θα βρεις όσα μοιάζουν με το #${l.id} σε τιμή και περιοχή. Πες μου τι σου άρεσε σε αυτό και ψάχνω κάτι πιο συγκεκριμένο.` };
    if (/πουλ|πωλησ|νοικιαζ|ιδιοκτ|sell|owner/.test(n)) return { text: `Αναλαμβάνουμε την προβολή του ακινήτου σου από την πρώτη φωτογραφία ως την υπογραφή. Δες πώς δουλεύουμε: ${link('sell.html', 'Πώληση μαζί μας')}. Θες να σε καλέσει ένας σύμβουλος για μια εκτίμηση;` };
    if (/golden|visa|αδεια διαμονης|residence/.test(n)) return { text: `Η Golden Visa δίνει άδεια διαμονής με αγορά ακινήτου. Τα όρια επένδυσης ανά περιοχή και τα βήματα είναι στον οδηγό μας: ${link('article.html?a=golden-visa-greece-odigos-2026', 'Golden Visa: ο οδηγός')}.` };
    if (/τιμ|ποσο κοστ|ακριβ|price|cost|€/.test(n)) return { text: `Οι τιμές ανά τ.μ. για κάθε περιοχή είναι στη σελίδα ${link('prices.html', 'Τιμές ακινήτων')}. Πες μου την περιοχή που σε ενδιαφέρει και σου λέω τι να περιμένεις.` };
    if (/σπιτι|διαμερισμ|ακινητ|ψαχν|αγορ|μονοκατ|μεζονετ|buy|home|house|apartment|flat/.test(n)) return { text: `Μπορώ να σε βοηθήσω να βρεις ακίνητο. Πες μου περιοχή, προϋπολογισμό και πόσα υπνοδωμάτια θες, ή δες όλα τα ακίνητα: ${link('list.html', 'Αναζήτηση ακινήτων')}.` };
    return { text: 'Καλή ερώτηση! Δεν είμαι σίγουρος ότι έχω την ακριβή απάντηση, οπότε την πέρασα σε σύμβουλο της ReWize. Θα σου απαντήσει εδώ.', human: true };
  }

  // ---------- The window ----------
  let launch, panel, opened = false, agentData = null;
  const agentMode = () => { const s = session(); return !!(s && !s.fresh && agentData?.agent); };

  function build() {
    launch = document.createElement('button');
    launch.type = 'button';
    launch.className = 'rwc-launch';
    launch.setAttribute('aria-label', 'Συνομιλία με τη ReWize');
    launch.setAttribute('aria-expanded', 'false');
    launch.innerHTML = `${svg(I.chat)}<span class="rwc-launch__dot" hidden></span>`;
    launch.addEventListener('click', () => (opened ? close() : open()));
    panel = document.createElement('section');
    panel.className = 'rwc';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Συνομιλία με τη ReWize');
    document.body.append(panel, launch);
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    panel.addEventListener('click', onClick);
    panel.addEventListener('submit', onSubmit);
  }

  function head() {
    if (agentMode()) {
      const a = agentData.agent;
      return `<header class="rwc__head"><span class="rwc__avatar">${esc(a.initials)}</span>
        <div><b>${esc(a.name)}</b><small>${esc(a.role)}</small></div>
        <button type="button" class="rwc__x" data-close aria-label="Κλείσιμο">${svg(I.close)}</button></header>`;
    }
    return `<header class="rwc__head"><span class="rwc__avatar rwc__avatar--ai">${svg(I.spark)}</span>
      <div><b>Βοηθός ReWize</b><small><span class="rwc__ai">AI</span> Απαντά αμέσως, όλο το 24ωρο</small></div>
      <button type="button" class="rwc__x" data-close aria-label="Κλείσιμο">${svg(I.close)}</button></header>`;
  }

  // Desktop: the QR to carry on from the phone. Phones: a button to the app.
  function carry() {
    if (wide.matches) {
      return `<div class="rwc__carry"><span class="rwc__qr" aria-hidden="true"></span>
        <p><b>Συνέχισε τη συνομιλία από το κινητό σου</b><span>Σκάναρε με την κάμερα: ανοίγει στην εφαρμογή ReWize, ή σε στέλνει να την κατεβάσεις.</span></p></div>`;
    }
    return `<button type="button" class="rwc__app" data-app>${svg(I.phone)}<span>Συνέχισε στην εφαρμογή ReWize</span></button>`;
  }

  function bubble(m) {
    const who = m.from === 'me' ? 'me' : m.from === 'agent' ? 'agent' : 'ai';
    // What the visitor typed stays as typed (no translation); the assistant's links are ours.
    const body = who === 'me' ? `<p translate="no">${esc(m.text)}</p>` : `<p>${m.html ? m.text : esc(m.text)}</p>`;
    return `<li class="rwc-msg rwc-msg--${who}">${body}</li>`;
  }

  // After the first answer: the mobile, then the SMS code; "Όχι τώρα" puts it away.
  function phoneCard() {
    if (agentMode() || st.verified || st.step === 'skip' || !st.msgs.some((m) => m.from === 'me')) return '';
    if (st.step === 'code') {
      return `<li class="rwc-card"><form data-form="code" novalidate>
        <p><b>Γράψε τον κωδικό</b><span>Σου στείλαμε SMS με 6 ψηφία στο <span translate="no">${esc(st.mobile)}</span>.</span></p>
        <div class="rwc-card__row"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="Κωδικός SMS"><button class="btn" type="submit">Επιβεβαίωση</button></div>
        <em class="rwc-card__err" hidden></em>
        <button type="button" class="rwc-card__later" data-step="phone">Άλλος αριθμός</button></form></li>`;
    }
    return `<li class="rwc-card"><form data-form="phone" novalidate>
      <p><b>Θες να μάθεις μόλις απαντήσει σύμβουλος;</b><span>Άφησε το κινητό σου: σου στέλνουμε SMS και συνεχίζεις τη συνομιλία από όπου θες.</span></p>
      <div class="rwc-card__row"><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" value="${esc(st.mobile || '+30 ')}" aria-label="Κινητό"><button class="btn" type="submit">Συνέχεια</button></div>
      <em class="rwc-card__err" hidden></em>
      <button type="button" class="rwc-card__later" data-step="skip">Όχι τώρα</button></form></li>`;
  }

  function render() {
    const agent = agentMode();
    const msgs = agent
      ? [...agentData.chat.map((m) => ({ from: m.from === 'me' ? 'me' : 'agent', text: m.text })), ...(load('rw-chat-agent', []))]
      : [{ from: 'ai', text: greeting() }, ...st.msgs];
    const showChips = !agent && !st.msgs.length;
    panel.innerHTML = `${head()}${carry()}
      <ol class="rwc__msgs" aria-live="polite">${msgs.map(bubble).join('')}${typing ? '<li class="rwc-msg rwc-msg--ai rwc-typing" aria-label="Γράφει…"><i></i><i></i><i></i></li>' : ''}${phoneCard()}</ol>
      ${showChips ? `<div class="rwc__chips">${chips().map((c) => `<button type="button" data-say="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <form class="rwc__form" data-form="msg"><textarea name="text" rows="1" placeholder="${agent ? `Γράψε στην ${esc(agentData.agent.first)}…` : 'Γράψε το μήνυμά σου…'}" aria-label="Μήνυμα"></textarea>
        <button type="submit" aria-label="Αποστολή">${svg(I.send)}</button></form>
      <p class="rwc__fine">${agent ? 'Μιλάς με άνθρωπο της ReWize, όχι με αυτόματο βοηθό.' : 'Απαντά ο AI βοηθός της ReWize και μπορεί να κάνει λάθη. Για ραντεβού και προσφορές σε συνδέει με σύμβουλο.'}</p>`;
    const list = panel.querySelector('.rwc__msgs');
    list.scrollTop = list.scrollHeight;
    if (wide.matches) drawQr();
  }

  // The QR: the same conversation on the phone. Drawn by qrcode-generator (cdnjs), loaded the first time.
  let qrLib = null;
  function drawQr() {
    const box = panel.querySelector('.rwc__qr');
    if (!box) return;
    const url = `${PREVIEW}?chat=${st.id}`;
    const paint = () => { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); };
    if (window.qrcode) { paint(); return; }
    qrLib ||= new Promise((ok, fail) => { const s = document.createElement('script'); s.src = QR_LIB; s.onload = ok; s.onerror = fail; document.head.append(s); });
    qrLib.then(paint).catch(() => { box.classList.add('is-off'); });
  }

  let typing = false;
  function send(text) {
    text = text.trim();
    if (!text) return;
    if (agentMode()) {
      const mine = load('rw-chat-agent', []);
      mine.push({ from: 'me', text, at: now() });
      keep('rw-chat-agent', mine);
      render();
      return;
    }
    st.msgs.push({ from: 'me', text, at: now() });
    save();
    typing = true;
    render();
    setTimeout(() => {
      typing = false;
      const a = answer(text);
      st.msgs.push({ from: 'ai', text: a.text, html: true, at: now(), human: !!a.human });
      save();
      render();
      if (!opened) launch.querySelector('.rwc-launch__dot').hidden = false;
    }, 900);
  }

  function onSubmit(e) {
    e.preventDefault();
    const f = e.target;
    const err = f.querySelector('.rwc-card__err');
    const fail = (m) => { err.textContent = t(m); err.hidden = false; };
    if (f.dataset.form === 'msg') { const ta = f.elements.text; send(ta.value); panel.querySelector('textarea')?.focus(); return; }
    if (f.dataset.form === 'phone') {
      const v = f.elements.mobile.value.replace(/[^\d+]/g, '');
      const gr = v.startsWith('+30') ? v.slice(3) : v.startsWith('+') ? null : v;
      if (gr != null ? !/^69\d{8}$/.test(gr) : !/^\+\d{7,15}$/.test(v)) return fail('Γράψε ένα κινητό, π.χ. 690 123 4567.');
      st.mobile = gr != null ? `+30 ${gr.slice(0, 3)} ${gr.slice(3, 6)} ${gr.slice(6)}` : v;
      st.step = 'code';
      save();
      render();
      panel.querySelector('input[name="code"]')?.focus();
      return;
    }
    if (f.dataset.form === 'code') {
      const c = f.elements.code.value.replace(/\D/g, '');
      if (c.length !== 6) return fail('Ο κωδικός έχει 6 ψηφία.');
      if (c === '000000') return fail('Ο κωδικός δεν είναι σωστός. Δες ξανά το SMS ή ζήτα καινούριο.');
      st.verified = true;
      st.step = 'done';
      st.msgs.push({ from: 'ai', text: `Ευχαριστώ! Θα σου στείλουμε SMS στο ${st.mobile} μόλις απαντήσει σύμβουλος, και θα συνεχίσεις τη συνομιλία από εδώ ή από την εφαρμογή.`, at: now() });
      save();
      render();
    }
  }

  function onClick(e) {
    if (e.target.closest('[data-close]')) { close(); return; }
    const say = e.target.closest('[data-say]');
    if (say) { send(say.dataset.say); return; }
    const step = e.target.closest('[data-step]');
    if (step) { st.step = step.dataset.step === 'skip' ? 'skip' : ''; save(); render(); return; }
    if (e.target.closest('[data-app]')) {
      // Production: https://rewize.com/chat?c=<id>, a universal link: the app opens on this conversation, or the App Store.
      if (!panel.querySelector('.rwc-soon')) {
        panel.querySelector('[data-app]').insertAdjacentHTML('afterend', '<p class="rwc-soon">Η εφαρμογή ReWize για iPhone έρχεται σύντομα στο App Store. Θα ανοίγει αυτή τη συνομιλία εκεί που την άφησες.</p>');
      }
    }
  }

  // Enter sends, Shift+Enter is a new line; the box grows with the text.
  document.addEventListener('keydown', (e) => {
    if (e.target.matches?.('.rwc__form textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.matches?.('.rwc__form textarea')) { e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`; }
  });

  function open() {
    // On the account Overview the chat with the agent is on the page itself.
    if (page === 'me' && document.getElementById('chat')) { document.getElementById('chat').scrollIntoView({ behavior: 'smooth', block: 'center' }); document.getElementById('chat-input')?.focus({ preventScroll: true }); return; }
    opened = true;
    render();
    panel.hidden = false;
    launch.setAttribute('aria-expanded', 'true');
    launch.querySelector('.rwc-launch__dot').hidden = true;
    document.documentElement.classList.add('rwc-open');
    panel.querySelector('textarea').focus({ preventScroll: true });
  }
  function close() {
    opened = false;
    panel.hidden = true;
    launch.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('rwc-open');
    launch.focus({ preventScroll: true });
  }

  function start() {
    build();
    // The agent and the conversation with them (demo data, as on the account pages).
    fetch('data/demo-user.json').then((r) => r.json()).then((d) => { agentData = { agent: d.agent, chat: [...(d.chat || []), ...(d.ownerChat || [])].sort((a, b) => a.at.localeCompare(b.at)) }; if (opened) render(); }).catch(() => {});
    wide.addEventListener?.('change', () => { if (opened) render(); });
    // ?chat=<id> (the QR): open with the conversation.
    if (new URLSearchParams(location.search).has('chat')) open();
  }
  window.RWChat = { open, close };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
