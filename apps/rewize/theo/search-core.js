// Search core shared by the homepage (mix.js) and the property list (list.js): which listings
// match a set of filters, the filters in the URL, and the AI search (demo) that turns a Greek
// sentence into the same filters with plain rules. Loaded before the page's own script.
//
// A filter set (f): mode 'sale'|'rent'; cat '', 'res', 'pro' or 'land'; places [{key, short, test}];
// min/max price; bed, bath, sqm minimums; lux; types [property types]; floor '' | 'g' (ground) |
// '1' | '3' (that floor or higher); park, lift, store, furn; en (lowest energy class accepted);
// yr '' | 'new' | a year (built that year or later); cond (condition: "Ανακαινισμένο", …); heat (heating
// type); fuel (heating source); ft [feature ids, all required]; near [places within a 15-minute walk:
// school, super, hospital, pharmacy, center]; shape (an area drawn on the map: [[lat, lng], …], or null).

window.RWSearch = (() => {
  const CATEGORY = {
    res: ['Διαμέρισμα', 'Μεζονέτα', 'Μονοκατοικία', 'Μονοκατοικία σε συγκρότημα', 'Στούντιο', 'Λοφτ'],
    pro: ['Κατάστημα', 'Γραφείο', 'Κτήριο', 'Κτίριο', 'Βιομηχανικό Κτίριο', 'Ξενοδοχείο', 'Αποθήκη', 'Πάρκινγκ'],
    land: ['Οικόπεδο', 'Αγροτεμάχιο'],
  };
  const CAT_NAME = { res: 'Κατοικία', pro: 'Επαγγελματικό', land: 'Γη', '': 'Όλες οι κατηγορίες' };
  const ENERGY = ['Α+', 'Α', 'Β+', 'Β', 'Γ', 'Δ', 'Ε', 'Ζ', 'Η'];
  const NEAR = { school: 'Σχολείο', super: 'Σουπερμάρκετ', pharmacy: 'Φαρμακείο', hospital: 'Νοσοκομείο', center: 'Κέντρο περιοχής' };
  const WALK = 15;  // minutes: "near" means within a 15-minute walk
  const NEW_SINCE = new Date().getFullYear() - 5;  // "Νεόδμητο": built in the last five years
  const FLOOR = { g: 'Ισόγειο', 1: '1ος όροφος και πάνω', 3: '3ος όροφος και πάνω' };
  const YEAR = { new: 'Νεόδμητο', 2010: 'Από 2010', 2000: 'Από 2000', 1980: 'Από 1980' };

  // Shorter labels for some of rewize.com's feature names.
  const FEATURE_LABEL = { 'Διαθέτει Κήπο': 'Κήπος', 'Ιδανικό για Φοιτητές': 'Φοιτητικό', 'Ανεμπόδιστη θέα που δεν θα κλείσει': 'Ανεμπόδιστη θέα',
    'Προσβάσιμο για άτομα με ειδικές ανάγκες': 'Προσβάσιμο ΑμεΑ', 'Δυνατότητα διαχωρισμού σε δύο ανεξάρτητες κατοικίες': 'Διαχωρίζεται σε δύο κατοικίες' };
  const featureLabel = (name) => FEATURE_LABEL[name] || name;

  // The AI search (a sentence → filters) is off until the real model is ready (Theo, 2026-11-09): the list hides
  // its box and the note, the homepage its "AI αναζήτηση" tab. Turn it back on here.
  const AI_SEARCH = false;

  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').trim();
  const euro = (n) => `${Number(n).toLocaleString('el-GR')}\u00A0€`;
  const isNew = (l) => (l.yr && l.yr >= NEW_SINCE) || /νεοδμητ|υπο κατασκευ/.test(norm(l.cond));

  function empty(mode = 'sale') {
    return { mode, cat: 'res', places: [], min: null, max: null, bed: 0, bath: 0, sqm: 0, lux: false,
      types: [], floor: '', park: false, lift: false, store: false, furn: false, en: '', yr: '', cond: '', heat: '', fuel: '', ft: [], near: [], shape: null };
  }

  function matches(l, f) {
    if (l.mode !== f.mode) return false;
    if (f.cat && !CATEGORY[f.cat].includes(l.type)) return false;
    if (f.types.length && !f.types.includes(l.type)) return false;
    if (f.places.length && !f.places.some((p) => p.test(l))) return false;
    if (f.min != null && (l.ask || l.price < f.min)) return false;
    if (f.max != null && (l.ask || l.price > f.max)) return false;
    if (f.bed && !(l.bed >= f.bed)) return false;
    if (f.bath && !(l.bath >= f.bath)) return false;
    if (f.sqm && !(l.sqm >= f.sqm)) return false;
    if (f.lux && !l.lux) return false;
    if (f.floor === 'g' && l.fl !== 0) return false;
    if ((f.floor === '1' || f.floor === '3') && !(l.fl >= Number(f.floor))) return false;
    if ((f.park && !l.park) || (f.lift && !l.lift) || (f.store && !l.store) || (f.furn && !l.furn)) return false;
    if (f.en && !(l.en && ENERGY.indexOf(l.en) <= ENERGY.indexOf(f.en))) return false;
    if (f.yr === 'new' ? !isNew(l) : f.yr && !(l.yr >= Number(f.yr))) return false;
    if (f.cond && l.cond !== f.cond) return false;
    if (f.heat && l.heat !== f.heat) return false;
    if (f.fuel && l.fuel !== f.fuel) return false;
    if (f.ft.length && !f.ft.every((id) => l.ft && l.ft.includes(id))) return false;
    if (f.near.length && !f.near.every((k) => l.wk && l.wk[k] != null && l.wk[k] <= WALK)) return false;
    if (f.shape && !(l.lat != null && inShape(l.lat, l.lng, f.shape))) return false;
    return true;
  }

  // Is the point inside the drawn shape (ray casting; lat/lng are close enough to flat at this size)?
  function inShape(lat, lng, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ai, bi] = pts[i], [aj, bj] = pts[j];
      if ((ai > lat) !== (aj > lat) && lng < ((bj - bi) * (lat - ai)) / (aj - ai) + bi) inside = !inside;
    }
    return inside;
  }

  // ---------- URL ----------

  function toParams(f, params = new URLSearchParams()) {
    params.set('mode', f.mode);
    params.set('cat', f.cat);
    f.places.forEach((p) => params.append('p', p.key));
    if (f.min != null) params.set('min', f.min);
    if (f.max != null) params.set('max', f.max);
    for (const k of ['bed', 'bath', 'sqm']) if (f[k]) params.set(k, f[k]);
    for (const k of ['lux', 'park', 'lift', 'store', 'furn']) if (f[k]) params.set(k, '1');
    for (const k of ['floor', 'en', 'yr', 'cond', 'heat', 'fuel']) if (f[k]) params.set(k, f[k]);
    if (f.types.length) params.set('types', f.types.join(','));
    if (f.ft.length) params.set('ft', f.ft.join(','));
    if (f.near.length) params.set('near', f.near.join(','));
    if (f.shape) params.set('shape', f.shape.map(([a, b]) => `${a.toFixed(4)},${b.toFixed(4)}`).join(';'));
    return params;
  }

  // placeFromKey turns a "p" value back into a place of the page's own index.
  function fromParams(params, placeFromKey) {
    const f = empty(params.get('mode') === 'rent' ? 'rent' : 'sale');
    if (params.has('cat')) f.cat = params.get('cat') in CATEGORY ? params.get('cat') : '';
    f.places = params.getAll('p').map(placeFromKey).filter(Boolean);
    const n = (k) => (params.has(k) && params.get(k) !== '' ? Number(params.get(k)) : null);
    f.min = n('min'); f.max = n('max');
    for (const k of ['bed', 'bath', 'sqm']) f[k] = n(k) || 0;
    for (const k of ['lux', 'park', 'lift', 'store', 'furn']) f[k] = params.get(k) === '1';
    if (['g', '1', '3'].includes(params.get('floor'))) f.floor = params.get('floor');
    if (ENERGY.includes(params.get('en'))) f.en = params.get('en');
    if (params.get('yr') in YEAR) f.yr = params.get('yr');
    for (const k of ['cond', 'heat', 'fuel']) f[k] = params.get(k) || '';
    const list = (k) => (params.get(k) || '').split(',').filter(Boolean);
    f.types = list('types');
    f.ft = list('ft').map(Number).filter(Boolean);
    f.near = list('near').filter((k) => k in NEAR);
    const shape = (params.get('shape') || '').split(';').map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (shape.length >= 3) f.shape = shape;
    return f;
  }

  // ---------- Labels of a filter set (chips, "Κατάλαβα") ----------

  function labels(f, features = {}) {
    const out = [];
    const price = f.min != null && f.max != null ? `${euro(f.min)} – ${euro(f.max)}` : f.min != null ? `από ${euro(f.min)}` : f.max != null ? `έως ${euro(f.max)}` : '';
    if (price) out.push(['price', price]);
    if (f.types.length) out.push(['types', f.types.join(', ')]);
    if (f.bed) out.push(['bed', `${f.bed}+ ${f.bed === 1 ? 'υπνοδωμάτιο' : 'υπνοδωμάτια'}`]);
    if (f.bath) out.push(['bath', `${f.bath}+ ${f.bath === 1 ? 'μπάνιο' : 'μπάνια'}`]);
    if (f.sqm) out.push(['sqm', `${f.sqm}+ τ.μ.`]);
    if (f.floor) out.push(['floor', FLOOR[f.floor]]);
    if (f.park) out.push(['park', 'Πάρκινγκ']);
    if (f.lift) out.push(['lift', 'Ανελκυστήρας']);
    if (f.store) out.push(['store', 'Αποθήκη']);
    if (f.furn) out.push(['furn', 'Επιπλωμένο']);
    if (f.lux) out.push(['lux', 'Luxury']);
    if (f.en) out.push(['en', `Ενεργειακή ${f.en} ή καλύτερη`]);
    if (f.yr) out.push(['yr', YEAR[f.yr]]);
    if (f.cond) out.push(['cond', f.cond]);
    if (f.heat) out.push(['heat', f.heat]);
    if (f.fuel) out.push(['fuel', f.fuel]);
    f.ft.forEach((id) => out.push([`ft:${id}`, features[id] ? featureLabel(features[id]) : `#${id}`]));
    f.near.forEach((k) => out.push([`near:${k}`, `${NEAR[k]} ≤ ${WALK}′`]));
    if (f.shape) out.push(['shape', 'Περιοχή στον χάρτη']);
    return out;
  }

  // ---------- AI search (demo) ----------
  // Greek words compared by stem, so "στην Καλαμαριά" finds the municipality "Καλαμαριάς". In English
  // (i18n.js) it reads English too: the same rules with English words. Places are found in Latin letters in
  // both languages (their English names and transliterations, see "Place names in either alphabet").
  const EN = () => window.RWI18n?.lang === 'en';
  const stem = (w) => w.replace(/(ασ|εσ|ησ|οσ|ου|ων|α|η|ο|ι|σ)$/, '');
  const words = (s) => norm(s).split(/[^0-9a-zα-ω]+/).filter(Boolean);
  const GENERIC = new Set(['κεντρ', 'παραλι', 'λιμαν', 'αγορ']);  // area names too common to mean a place on their own
  const ROOMS = { δυαρι: 1, τριαρι: 2, τεσσαρι: 3, τεσσεραρι: 3, πενταρι: 4 };  // "τριάρι" = 2 bedrooms + living room
  const COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5 };  // "two-bedroom"
  const CLASS = { a: 'Α', b: 'Β', c: 'Γ', d: 'Δ', e: 'Ε', f: 'Ζ', g: 'Η' };  // energy classes in Latin letters
  const TYPES = [  // words for a property type, most specific first
    [/μεζονετ|maisonette/, 'Μεζονέτα'], [/μονοκατοικι|μονοκατοικια|βιλα|βιλλα|detached|villa/, 'Μονοκατοικία'],
    [/στουντιο|γκαρσονιερ|studio/, 'Στούντιο'], [/λοφτ|loft/, 'Λοφτ'], [/διαμερισμ|ρετιρε|apartment|\bflat\b|penthouse/, 'Διαμέρισμα'],
  ];
  // Everyday words for rewize.com's feature names (matched as written in the catalogue).
  const FEATURE_WORDS = [
    [/τζακι|fireplace/, 'Τζάκι'], [/κηπ|garden/, 'Διαθέτει Κήπο'], [/μπαλκον|balcon/, 'Μπαλκόνι'], [/κατοικιδ|σκυλ|γατ|\bpets?\b|\bdogs?\b|\bcats?\b/, 'Φιλικό προς κατοικίδια'],
    [/κλιματισ|κλιματιστ|air ?condition/, 'Κλιματιστικό'], [/ρετιρε|penthouse/, 'Ρετιρέ'], [/διαμπερ|dual aspect/, 'Διαμπερές'], [/γωνιακ|corner/, 'Γωνιακό'],
    [/φοιτητ|student/, 'Ιδανικό για Φοιτητές'], [/πανοραμ|panoram/, 'Πανοραμικό'], [/θεα|ανεμποδιστ|\bviews?\b/, 'Ανεμπόδιστη θέα που δεν θα κλείσει'],
    [/συναγερμ|alarm/, 'Συναγερμός'], [/ηλιακ|solar/, 'Ηλιακός θερμοσίφωνας'], [/αμεα|ειδικεσ αναγκεσ|αναπηρ|wheelchair|accessib/, 'Προσβάσιμο για άτομα με ειδικές ανάγκες'],
    [/νυχτεριν|night tariff/, 'Νυχτερινό Ρεύμα'], [/τεντ|awning/, 'Τέντες'], [/ντουλαπ|wardrobe|closet/, 'Εντοιχισμένες ντουλάπες'],
  ];
  const NEAR_WORDS = { school: /σχολει|school/, super: /σουπερ ?μαρκετ|super ?market/, pharmacy: /φαρμακει|pharmac|chemist/, hospital: /νοσοκομει|hospital/, center: /(κοντα|διπλα) στο κεντρο|κεντρο τησ? περιοχησ|(near|close to|next to) the cent(re|er)/ };

  const lstem = (w) => w.replace(/(as|es|is|os|us|on|a|e|i|o|s|u)$/, '');
  function placesIn(text, placeIndex) {
    const tw = new Set(words(text).map(stem).filter((w) => w.length >= 4));
    // Words typed in Latin letters, folded (folding shortens words). Greek words stay out: in Latin letters
    // "ευρώ" would meet "Έβρος" (evr) and "μετά" would meet "Μετς" (met).
    const tl = new Set(words(text).filter((w) => /[a-z]/.test(w)).map((w) => lstem(latin(w))).filter((w) => w.length >= 3));
    const order = { pref: 0, muni: 1, area: 2 };
    const hits = [];
    for (const p of placeIndex) {
      const kind = p.key.split('|')[0];
      const gr = words(p.short).map(stem).filter((w) => w.length >= 4);
      // Its Greek name, then in Latin letters (in either language) the name transliterated and its English
      // name: the first that the text holds in full. A municipality like "Πυλαίας-Χορτιάτη" is found by its
      // first name; anything else by all of its words.
      const tries = [[gr, tw]];
      for (const name of [p.short, window.RWPlaceNames?.[p.short]]) if (name) tries.push([words(latin(name)).map(lstem).filter((w) => w.length >= 3), tl]);
      let ws = null;
      let got = [];
      for (const [w, have] of tries) {
        const g = w.filter((x) => have.has(x));
        if (g.length && (g.length === w.length || (kind === 'muni' && g[0] === w[0]))) { ws = w; got = g; break; }
      }
      if (!ws) continue;
      if (kind === 'area' && gr.length === 1 && GENERIC.has(gr[0])) continue;
      hits.push({ p, kind, got: got.join(' ') });
    }
    // The same words found at several levels: keep the broadest (prefecture, then municipality, then area).
    const best = new Map();
    for (const h of hits) {
      const b = best.get(h.got);
      if (!b || order[h.kind] < order[b.kind]) best.set(h.got, h);
    }
    // Drop a place whose words are part of a longer match ("Θεσσαλονίκη" inside "Κέντρο Θεσσαλονίκης").
    const keep = [...best.values()];
    return keep.filter((h) => !keep.some((o) => o !== h && o.got.length > h.got.length && o.got.split(' ').includes(h.got))).map((h) => h.p);
  }

  // ctx: { placeIndex, features: {id: name}, mode (the page's current one) }
  function parse(text, ctx) {
    const t = norm(text);
    const f = empty(ctx.mode || 'sale');
    if (/ενοικ|νοικ|μισθ|rent|μηνα|to let|per month|monthly/.test(t)) f.mode = 'rent';
    else if (/αγορ|πωλησ|πουλ|buy|for sale|purchase/.test(t)) f.mode = 'sale';

    const type = TYPES.find(([re]) => re.test(t));
    const home = type || /σπιτι|κατοικι|δυαρι|τριαρι|τεσσ?ερ?αρι|\dαρι|\bhomes?\b|\bhouses?\b|bed/.test(t);
    if (/οικοπεδ|αγροτεμαχ|χωραφ|\bplots?\b|\bland\b|\bfield/.test(t)) f.cat = 'land';
    else if (!home && /γραφει|καταστημ|επαγγελματ|αποθηκ|ξενοδοχ|κτιρι|κτηρι|office|\bshops?\b|commercial|warehouse|hotel|building/.test(t)) f.cat = 'pro';
    if (f.cat === 'res' && type) f.types = [type[1]];

    if (/πολυτελ|luxury|lux/.test(t)) f.lux = true;
    if (/παρκινγκ|σταθμευσ|γκαραζ|πυλωτ|pilot|parking|garage/.test(t)) f.park = true;
    if (/ασανσερ|ανελκυστηρ|\blift\b|elevator/.test(t)) f.lift = true;
    if (/επιπλωμεν|furnished/.test(t)) f.furn = true;
    if (f.cat === 'res' && /αποθηκ|storage|storeroom/.test(t)) f.store = true;
    if (/νεοδμητ|καινουρι|καινουργ|new[- ]?build|newly built|brand new/.test(t)) f.cond = 'Νεόδμητο';
    else if (/υπο κατασκευ|νεα κατασκευ|under construction/.test(t)) f.cond = 'Υπό κατασκευή';
    else if (/ανακαινισμεν|renovated/.test(t)) f.cond = 'Ανακαινισμένο';
    if (/αυτονομ|independent heating|own heating/.test(t)) f.heat = 'Αυτόνομη θέρμανση';
    else if (/ενδοδαπεδ|underfloor/.test(t)) f.heat = 'Ενδοδαπέδια θέρμανση';
    else if (/κεντρικ\S* θερμανσ|central heating/.test(t)) f.heat = 'Κεντρική θέρμανση';
    if (/φυσικο αεριο|με αεριο|natural gas/.test(t)) f.fuel = 'Φυσικό Αέριο';
    else if (/αντλια θερμοτητασ|heat pump/.test(t)) f.fuel = 'Αντλία θερμότητας';
    else if (/πετρελαι|heating oil/.test(t)) f.fuel = 'Πετρέλαιο Θέρμανσης';
    // "όχι ισόγειο" / "not on the ground floor" means the 1st floor or higher, not the ground floor.
    if (/(?:οχι|εκτοσ|χωρισ|not|no)\s+(?:(?:απο\s+)?(?:το|στο|on the|the|a)\s+)?(?:ισογει|ground)/.test(t)) f.floor = '1';
    else if (/ισογει|ground floor/.test(t)) f.floor = 'g';
    let m = t.match(/ενεργειακ\S*(?:\s+κλασ\S*)?\s+([αβγδεζη])(\+?)/);
    if (m) f.en = m[1].toUpperCase() + m[2];
    else if ((m = t.match(/energy (?:class |rating )?([a-g])(\+?)(?![a-z])/))) f.en = CLASS[m[1]] + m[2];

    // Features by everyday word ("τζάκι", "κήπο", "φοιτητικό") or by their full name, then places within
    // a short walk ("κοντά σε σχολείο").
    const byName = {};
    for (const [id, name] of Object.entries(ctx.features || {})) if (!(name in byName)) byName[name] = Number(id);
    for (const [re, name] of FEATURE_WORDS) if (re.test(t) && byName[name] != null) f.ft.push(byName[name]);
    const tw = new Set(words(text).map(stem));
    for (const [name, id] of Object.entries(byName)) {
      const ws = words(name).map(stem).filter((w) => w.length >= 4);
      if (ws.length > 1 && ws.every((w) => tw.has(w)) && !f.ft.includes(id)) f.ft.push(id);
    }
    if (/κοντα|διπλα|απεχει|με τα ποδια|\bnear\b|close to|next to|walking distance|walk to/.test(t)) {
      for (const [k, re] of Object.entries(NEAR_WORDS)) if (re.test(t)) f.near.push(k);
    }
    f.places = placesIn(text, ctx.placeIndex || []);

    let rest = t;
    if ((m = rest.match(/(\d)\s*\+?\s*(υπνοδωματι|υπν|κρεβατοκαμαρ|-?\s*bed)/))) { f.bed = +m[1]; rest = rest.replace(m[0], ' '); }
    else if ((m = rest.match(/\b(one|two|three|four|five)[- ]bed/))) { f.bed = COUNT[m[1]]; rest = rest.replace(m[0], ' '); }
    else if ((m = rest.match(/(\d)\s*αρι/))) { f.bed = Math.max(0, +m[1] - 1); rest = rest.replace(m[0], ' '); }
    else { const w = Object.keys(ROOMS).find((k) => rest.includes(k)); if (w) f.bed = ROOMS[w]; }
    if ((m = rest.match(/(\d)\s*\+?\s*(?:μπαν|bath)/))) { f.bath = +m[1]; rest = rest.replace(m[0], ' '); }
    // A floor: "3ος όροφος", "3rd floor", or an ordinal on its own ("τουλάχιστον 3ος"), so it is not read as a price.
    if ((m = rest.match(/(\d)\s*(?:ο|οσ|ου|st|nd|rd|th)?\s*(?:οροφ|floor)|(?<![\d.,])(\d)(?:οσ|ου|ο)(?![α-ω\d])/))) {
      f.floor = Number(m[1] || m[2]) >= 3 ? '3' : '1';
      rest = rest.replace(m[0], ' ');
    }
    // Square metres are a minimum: "80-100 τμ" keeps 80.
    if ((m = rest.match(/(\d{2,4})\s*(?:(?:-|–|εωσ|μεχρι|με|και|to|and)\s*\d{2,4}\s*)?(τμ|τ\.μ|m2|m²|μ2|τετραγωνικ|sq\.? ?m|square met)/))) { f.sqm = +m[1]; rest = rest.replace(m[0], ' '); }
    // A year: "μετά το 2000", "built after 2000", and "(από) 2010 και μετά" / "2010 and later" / "2010+",
    // which would otherwise be read as a price.
    if ((m = rest.match(/(?:μετα το|απο το|χτισμεν\S* (?:μετα|απο)|built (?:after|since|from|in)|after|since)\s*(19[5-9]\d|20[0-2]\d)|(?:απο\s+(?:το\s+)?)?(19[5-9]\d|20[0-2]\d)\s*(?:και\s+(?:μετα|επειτα|νεοτερ\S*)|(?:and|or)\s+(?:later|newer|after)|\+)/))) {
      const y = Number(m[1] || m[2]);
      f.yr = y >= 2010 ? '2010' : y >= 2000 ? '2000' : '1980';
      rest = rest.replace(m[0], ' ');
    }

    // Prices: a number, a thousands word or a currency after it, and "έως" / "από" before it
    // (in English the € may come first: "up to €300,000").
    const amount = (num, unit, cue) => {
      let v = Number(/^\d{1,3}([.,\s]\d{3})+$/.test(num) ? num.replace(/[.,\s]/g, '') : num.replace(',', '.'));
      if (/^(χιλ|k|κ|thousand)/.test(unit || '')) v *= 1000;
      else if (/^(εκατ|million|mn|m)/.test(unit || '')) v *= 1e6;
      else if (f.mode === 'sale' && v < 10000 && cue) v *= 1000;   // "έως 300" on a sale means €300.000
      return v;
    };
    const NUM = '\\d{1,3}(?:[.,\\s]\\d{3})+|\\d+(?:[,.]\\d+)?';
    const UNIT = 'χιλιαδ|χιλ|k|κ(?=\\s|$)|εκατ|thousand|million|mn\\b|m(?=\\s|$)';

    // A range: "150 με 180 χιλ", "150-180k", "από 150 έως 180.000 €", "μεταξύ 400 και 600 ευρώ".
    // The thousands word or the € may be on one side only; it counts for both.
    const rangeRe = new RegExp(`(?<lead>απο|μεταξυ|between|from)?\\s*(?<c1>€|eur\\b)?\\s*(?<n1>${NUM})\\s*(?<u1>${UNIT})?[^\\s\\-–]*\\s*`
      + `(?<sep>-|–|εωσ|μεχρι|με|to|και|and)\\s*(?<c2>€|eur\\b)?\\s*(?<n2>${NUM})\\s*(?<u2>${UNIT})?[^\\s€]*\\s*(?<c3>ευρω|€|eur|euro)?`);
    if ((m = rest.match(rangeRe))) {
      const g = m.groups;
      const both = /και|and/.test(g.sep) ? /μεταξυ|between/.test(g.lead || '') : true;   // "και" only after "μεταξύ"
      const unit = g.u1 || g.u2;
      if (both && (g.lead || unit || g.c1 || g.c2 || g.c3)) {
        const a = amount(g.n1, g.u1 || unit, true), b = amount(g.n2, g.u2 || unit, true);
        f.min = Math.min(a, b); f.max = Math.max(a, b);
        rest = rest.replace(m[0], ' ');
      }
    }

    // One price. "όχι πάνω από" turns a minimum into a maximum; "γύρω στα 400" means ±15%.
    const MIN = 'απο|πανω απο|παραπανω απο|περισσοτερ\\S* απο|ακριβοτερ\\S* απο|τουλαχιστον|min|over|above|at least|more than|from';
    const MAX = 'εωσ|μεχρι|κατω απο|λιγοτερ\\S* απο|φθηνοτερ\\S* απο|το πολυ|max|up to|under|below|at most|less than';
    const ABOUT = 'γυρω σ\\S*|περιπου|κοντα σ\\S*|around|about|approximately|roughly|~';
    const priceRe = new RegExp(`(?:(?<neg>(?:οχι|not|no|δεν \\S+)\\s+)?(?<op>${MIN}|${MAX}|${ABOUT}))?\\s*(?<c1>€|eur\\b)?\\s*`
      + `(?<n>${NUM})\\s*(?<u>${UNIT})?[^\\s€]*\\s*(?<c2>ευρω|€|eur|euro)?`, 'g');
    for (const p of rest.matchAll(priceRe)) {
      const { neg, op, u } = p.groups;
      const cur = p.groups.c1 || p.groups.c2;
      const v = amount(p.groups.n, u, op || cur);
      if (!op && !u && !cur && v < 1000) continue;                          // a bare small number is not a price
      if (op && new RegExp(`^(?:${ABOUT})$`).test(op)) {
        const r = (x) => (x < 10000 ? Math.round(x / 10) * 10 : Math.round(x / 1000) * 1000);
        f.min = r(v * 0.85); f.max = r(v * 1.15);
        continue;
      }
      let isMin = !!op && new RegExp(`^(?:${MIN})$`).test(op);
      if (neg) isMin = !isMin;
      if (isMin) f.min = v; else f.max = v;
    }
    return f;
  }

  // What the AI search understood, in reading order.
  function understood(f, features) {
    return [f.mode === 'rent' ? 'Ενοικίαση' : 'Πώληση', f.types.length ? null : CAT_NAME[f.cat], ...f.places.map((p) => p.short),
      ...labels(f, features).map((x) => x[1])].filter(Boolean);
  }

  // A listing's page: the new property page (property.html) for the listings the demo has, rewize.com for the rest.
  const PROPERTY_PAGES = [7930, 7903, 7904, 7891, 7887, 7590, 7818, 7902, 6291];
  const listingLink = (id) => (PROPERTY_PAGES.includes(Number(id))
    ? `href="property.html?id=${id}"` : `href="https://rewize.com/akinito/${id}" target="_blank" rel="noopener"`);

  // ---------- Place names in either alphabet ----------
  // A place field matches a place typed in Greek or in Latin letters, whatever the page's language: its Greek
  // name, that name in Latin letters, and its English name (i18n/places.js, e.g. "Thessaloniki Centre"). Latin
  // text is folded so that the usual spellings meet: Toumba / Toumpa, Thessaloniki / Thesaloniki,
  // Chalkidiki / Halkidiki, Pylaia / Pilea, Kifissia / Kifisia.
  const GR2 = [['ου', 'u'], ['αι', 'e'], ['ει', 'i'], ['οι', 'i'], ['υι', 'i'], ['αυ', 'av'], ['ευ', 'ev'], ['μπ', 'b'], ['ντ', 'd'],
    ['γκ', 'g'], ['γγ', 'ng'], ['γχ', 'nh'], ['τσ', 'ts'], ['τζ', 'tz']];
  const GR1 = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o',
    π: 'p', ρ: 'r', σ: 's', τ: 't', υ: 'i', φ: 'f', χ: 'h', ψ: 'ps', ω: 'o' };
  function latin(s) {
    let t = norm(s);
    for (const [g, l] of GR2) t = t.split(g).join(l);
    t = t.replace(/[α-ω]/g, (c) => GR1[c] ?? c);
    return t.replace(/centre/g, 'center').replace(/ou/g, 'u').replace(/mb|mp/g, 'b').replace(/nd|nt/g, 'd').replace(/gk/g, 'g')
      .replace(/ch|kh/g, 'h').replace(/ph/g, 'f').replace(/ks/g, 'x').replace(/y/g, 'i').replace(/w/g, 'o').replace(/ai/g, 'e')
      .replace(/ei|oi|ee/g, 'i').replace(/c/g, 'k').replace(/([a-z])\1+/g, '$1');
  }
  // A label's English names, part by part ("Καλαμαριάς, Θεσσαλονίκη - Δήμος" → "Kalamaria, Thessaloniki").
  const enNames = (label) => String(label).split(/,\s*/).map((part) => { const n = part.split(' - ')[0]; return window.RWPlaceNames?.[n] || n; }).join(', ');
  // A place's text for a search box: Greek, Latin letters, English; on the English page its English label too.
  const searchKey = (label) => [norm(label), latin(label), latin(enNames(label)), EN() ? norm(RWI18n.t(label)) : '']
    .filter(Boolean).join(' | ');
  // How well what was typed matches a place's searchKey: 2 a name starts with it, 1 it is inside one, 0 not at all.
  function placeHit(key, typed) {
    const forms = [...new Set([norm(typed), latin(typed)])].filter((f) => f.length >= 2);
    let hit = 0;
    for (const part of key.split(' | ')) {
      for (const f of forms) {
        if (part.startsWith(f) || part.includes(` ${f}`) || part.includes(`, ${f}`)) return 2;
        if (part.includes(f)) hit = 1;
      }
    }
    return hit;
  }
  // A place's name as the page shows it (its English name in English).
  const shown = (name) => (EN() ? RWI18n.t(name) : name);

  return { AI_SEARCH, CATEGORY, CAT_NAME, ENERGY, NEAR, WALK, FLOOR, YEAR, norm, isNew, empty, matches, toParams, fromParams, labels, featureLabel, placesIn, parse, understood, searchKey, placeHit, latin, enNames, shown, listingLink };
})();
