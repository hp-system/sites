// Terms and privacy (legal.html?doc=terms | privacy; rewize.com/oroi-kai-proupotheseis, /politiki-aporritou).
// The text is rewize.com's, word for word (doc.js). Above it, "Με λίγα λόγια": four cards that say what a section
// says and lead to it. They only restate the text (section ids from data/legal/<doc>.json); the text prevails.
(() => {
  const { esc } = RWDoc;
  const d = RWDoc.doc(['terms', 'privacy'], 'terms');

  const ICON = {
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    sign: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z"/><path d="M14 4v5h5M8.5 16c1.5-2 2.5-2 3 0s1.5 1 2.5-.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>',
    scale: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/></svg>',
    data: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6"/></svg>',
    place: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2 2M15 8l2 2"/></svg>',
  };

  const C = {
    terms: {
      docTitle: 'Όροι χρήσης | ReWize',
      desc: 'Οι όροι χρήσης και παροχής υπηρεσιών του rewize.com: άδεια χρήσης, λογαριασμοί, cookies, ευθύνη και ισχύον δίκαιο.',
      meta: 'REWIZE Ι.Κ.Ε. · ΓΕΜΗ 181367406000',
      brief: [
        ['eye', 'Για προσωπική χρήση', 'Μπορείς να βλέπεις το περιεχόμενο για προσωπική, μη εμπορική χρήση. Η αντιγραφή φωτογραφιών και το web scraping απαγορεύονται.', 's2'],
        ['sign', 'Ο λογαριασμός σου είναι και εντολή', 'Με την εγγραφή αποδέχεσαι την εντολή υπόδειξης, και αν καταχωρείς ακίνητο, την εντολή ανάθεσης.', 's3'],
        ['info', 'Τα στοιχεία των αγγελιών', 'Τα δίνουν οι ιδιοκτήτες. Η ReWize δεν εγγυάται ότι είναι πάντα ακριβή, πλήρη ή ενημερωμένα.', 's6'],
        ['scale', 'Ελληνικό δίκαιο', 'Για κάθε διαφορά αρμόδια είναι τα δικαστήρια της Θεσσαλονίκης.', 's11'],
      ],
      askH: 'Έχεις ερώτηση για τους όρους;',
      ask: 'Γράψε μας ή πάρε μας τηλέφωνο, Δευτέρα με Παρασκευή 09:30 – 19:00.',
      askBtns: [['contact.html', 'Επικοινωνία', true], ['tel:+302311241560', '+30 2311 24.15.60']],
      more: [
        ['legal.html?doc=privacy', 'Πολιτική απορρήτου', 'Ποια δεδομένα κρατάμε, γιατί και για πόσο.'],
        ['order.html?doc=upodeiksi', 'Εντολή υπόδειξης', 'Τι αποδέχεσαι όταν βλέπεις ακίνητα με λογαριασμό.'],
        ['order.html?doc=anathesi', 'Εντολή ανάθεσης', 'Τι υπογράφει ο ιδιοκτήτης που αναθέτει το ακίνητό του.'],
      ],
    },
    privacy: {
      docTitle: 'Πολιτική απορρήτου | ReWize',
      desc: 'Η πολιτική απορρήτου του rewize.com: ποια δεδομένα συλλέγουμε, γιατί, πού και για πόσο τα κρατάμε, τα cookies και τα δικαιώματά σου.',
      meta: 'Τελευταία ανανέωση: 1 Σεπτεμβρίου 2023 · ισχύει από 1 Ιουνίου 2022',
      brief: [
        ['data', 'Ποια δεδομένα', 'Όταν απλώς περιηγείσαι, τα τυπικά στοιχεία του browser και της συσκευής. Όταν κάνεις λογαριασμό, όνομα, email και κινητό, επιβεβαιωμένα με email και SMS.', 's1'],
        ['place', 'Πού και για πόσο', 'Στην Ελλάδα και τη Γερμανία. Τα ανώνυμα έως 6 μήνες, του λογαριασμού όσο υπάρχει ο λογαριασμός και όσο ορίζει ο νόμος.', 's5'],
        ['sign', 'Τα ακίνητα που ανοίγεις', 'Με λογαριασμό, καταγράφονται με ημερομηνία και ώρα: έτσι λειτουργεί η εντολή υπόδειξης.', 's6'],
        ['key', 'Τα δικαιώματά σου', 'Για πρόσβαση, διόρθωση ή διαγραφή γράψε στο dpo@ReWize.gr. Για καταγγελία, στην Αρχή Προστασίας Δεδομένων.', 's14'],
      ],
      askH: 'Ερωτήσεις για τα δεδομένα σου;',
      ask: 'Για πρόσβαση, διόρθωση, διαγραφή ή φορητότητα των δεδομένων σου, γράψε μας. Αν θεωρείς ότι παραβιάζονται τα δικαιώματά σου, μπορείς να απευθυνθείς στην Αρχή Προστασίας Δεδομένων Προσωπικού Χαρακτήρα.',
      askBtns: [['mailto:dpo@ReWize.gr', 'dpo@ReWize.gr', true], ['https://www.dpa.gr', 'Αρχή Προστασίας Δεδομένων']],
      more: [
        ['legal.html?doc=terms', 'Όροι χρήσης', 'Τι αποδέχεσαι όταν χρησιμοποιείς το rewize.com.'],
        ['order.html?doc=upodeiksi', 'Εντολή υπόδειξης', 'Πώς καταγράφονται τα ακίνητα που βλέπεις.'],
        ['contact.html', 'Επικοινωνία', 'Τηλέφωνο, email και τα γραφεία μας.'],
      ],
    },
  };

  const c = C[d];
  RWDoc.nav(d);
  RWDoc.crumbs(d);
  document.title = c.docTitle;
  document.querySelector('meta[name="description"]').content = c.desc;

  const $ = (id) => document.getElementById(id);
  $('lg-meta').textContent = c.meta;
  $('lg-brief').innerHTML = c.brief.map(([i, h, p, s]) => `
    <a class="lg-brief__card" href="#${s}">
      <span class="lg-brief__icon">${ICON[i]}</span>
      <strong>${esc(h)}</strong>
      <span class="lg-brief__p">${esc(p)}</span>
      <span class="lg-brief__go">Στο κείμενο</span>
    </a>`).join('');
  $('lg-ask-h').textContent = c.askH;
  $('lg-ask-text').textContent = c.ask;
  $('lg-ask-btns').innerHTML = c.askBtns.map(([h, t, main]) => {
    const ext = /^https?:/.test(h);
    return `<a class="btn${main ? '' : ' btn--ghost'}" href="${h}"${ext ? ' target="_blank" rel="noopener"' : ''}${/^(mailto|tel):/.test(h) ? ' translate="no"' : ''}>${esc(t)}</a>`;
  }).join('');
  $('lg-more').innerHTML = c.more.map(([h, t, p]) => `<a class="lg-more__card" href="${h}"><strong>${esc(t)}</strong><span>${esc(p)}</span></a>`).join('');

  const body = $('lg-body');
  let data;
  RWDoc.load(d).then((x) => {
    data = x;
    $('lg-title').textContent = data.title;
    $('lg-title').setAttribute('translate', 'no');
    $('lg-sub').textContent = data.sub;
    $('lg-sub').setAttribute('translate', 'no');
    RWDoc.body(body, data);
    RWDoc.toc($('lg-toc'), data.sections || []);
    // A card whose section is missing in this language leads nowhere: drop it.
    document.querySelectorAll('.lg-brief__card').forEach((a) => { if (!document.getElementById(a.getAttribute('href').slice(1))) a.remove(); });
    RWDoc.jump();
    const [el, en] = RWSeo.docs[d];
    RWSeo.set({ el, en, crumbs: [['Αρχική', '/'], [RWDoc.NAMES[d], el]] });
  });
  RWDoc.tools(body, () => (data ? data.title : ''));
})();
