// ═══════════════════════════════════════════════════════════════════════════
// PROPERTY COST CALCULATOR — Greece 2026 (the tax article).
// Same rates and rules as the old site's calculator (read from its script and
// ported unchanged in the approved mockup, George 20/10/2026). Default example:
// €350,000 resale → €20,092 on top (5.74 %): the notary by the official scale (notaryFee). The texts of both tax
// pages quote this example; scripts/test-tax-example.mjs keeps them equal to compute(DEFAULTS).
//
// One module, two uses: the server renders the calculator WITH the default
// results (readable without JavaScript and by Google), the browser recomputes on
// every change. The markdown marker `<!-- widget: cost-calculator -->` is replaced
// by `calcHtml()` (see remarkWidgets).
// ═══════════════════════════════════════════════════════════════════════════
export const RATES = {
  tt: 0.0309, tt2027: 0.15, vat: 0.24, notary: 0.01, lawyer: 0.01, registry: 0.005, tap: 0.0003,
  enfia: { village: [2.5, 3.5], coastal: [4, 6], premium: [7, 10] } as Record<string, [number, number]>,
};

export type Inputs = {
  price: number; ptype: 'resale' | 'newsusp' | 'newvat'; buyer: 'eu' | 'noneu';
  sqm: number; zone: 'village' | 'coastal' | 'premium'; rent: number;
  rate2027: boolean; insured: boolean; notary: boolean; lawyer: boolean; registry: boolean;
};

export const DEFAULTS: Inputs = {
  price: 350000, ptype: 'resale', buyer: 'eu', sqm: 120, zone: 'coastal', rent: 0,
  rate2027: false, insured: true, notary: true, lawyer: true, registry: true,
};

export const eur = (n: number) => '€' + Math.round(n).toLocaleString('en-GB');
export const pct = (n: number) => (n * 100).toFixed(2) + ' %';

// ── Languages ────────────────────────────────────────────────────────────────
// English (the tax article and the P19 guide) and Greek (/φοροι-ακινητων, sites #559). The Greek labels and notes are
// the old Greek page's calculator texts word for word (its `data-calc-i18n` block), and its number format: 21.245 €,
// 6,07 %. One exception: the old notary label said «≈1 %», while the notary row here follows the official scale
// (notaryFee below), so the Greek notary labels drop the «≈1 %» / «~1 %» and keep the rest of the old words.
export type CalcLang = 'en' | 'el';
const elEur = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
const elPct = (n: number) => (n * 100).toFixed(2).replace('.', ',') + ' %';
const EL_ZONE: Record<string, string> = { village: 'ενδοχώρα', coastal: 'παραθαλάσσια', premium: 'premium' };

const TX = {
  en: {
    eur, pct,
    vat: 'VAT 24 % (new build, developer opted out of the suspension)',
    nVat: 'No transfer tax is due when VAT applies. Most developers use the suspension until 31 Dec 2026: ask for it in writing.',
    tt: (r2027: boolean) => 'Transfer tax ' + (r2027 ? '15 % (announced non-EU rate, planned 1 Jul 2027)' : '3.09 %'),
    nSusp: (s: string) => 'New build under the VAT suspension (Law 5246/2025, until 31 Dec 2026): 3.09 % instead of 24 % VAT, saving ' + s + '.',
    notary: 'Notary (official scale) + 24 % VAT', lawyer: 'Lawyer ≈1 % + 24 % VAT', registry: 'Land registry ≈0.5 %',
    enfia: (zone: string, ins: string | null) => 'ENFIA (estimate, ' + zone + ' zone' + (ins ? ', insured −' + ins + ' %' : '') + ')',
    tap: 'Municipal fee TAP (via electricity bill, estimate)',
    income: (rent: number) => 'Income tax on €' + rent.toLocaleString('en-GB') + ' rent (2026 brackets, after 5 % deduction)',
    net: 'Net rent after tax',
    nNoneu: 'Non-EU buyer: today you pay the same 3.09 %. A 15 % rate was announced on 6 Sept 2026 for purchases from 1 July 2027 (not yet law). Tick the box above to see the impact.',
    nGvOk: 'Golden Visa: this purchase meets the Halkidiki threshold (€400,000, single property ≥120 m²). Residence permit for the buyer and family, renewable every 5 years.',
    nGvSize: 'Golden Visa: the price qualifies (€400,000) but the property must be at least 120 m².',
    nSurcharge: 'Total Greek property value above about €500,000: an ENFIA surcharge of 0.1–1 % on the excess may apply.',
    nCgt: 'Selling later: no capital gains tax for private individuals until 31 Dec 2026.',
  },
  el: {
    eur: elEur, pct: elPct,
    vat: 'ΦΠΑ 24 % (νεόδμητο, ο κατασκευαστής δεν χρησιμοποιεί την αναστολή)',
    nVat: 'Με ΦΠΑ δεν οφείλεται φόρος μεταβίβασης. Οι περισσότεροι κατασκευαστές χρησιμοποιούν την αναστολή έως 31/12/2026: ζητήστε το γραπτώς.',
    tt: (r2027: boolean) => r2027 ? 'Φόρος μεταβίβασης 15 % (ανακοινωμένος για εκτός ΕΕ, σχεδιάζεται από 1/7/2027)' : 'Φόρος μεταβίβασης 3,09 %',
    nSusp: (s: string) => 'Νεόδμητο με αναστολή ΦΠΑ (Ν. 5246/2025, έως 31/12/2026): 3,09 % αντί για ΦΠΑ 24 %, όφελος ' + s + '.',
    notary: 'Συμβολαιογράφος + ΦΠΑ 24 %', lawyer: 'Δικηγόρος ≈1 % + ΦΠΑ 24 %', registry: 'Κτηματολόγιο ≈0,5 %',
    enfia: (zone: string, ins: string | null) => 'ΕΝΦΙΑ (εκτίμηση, ζώνη ' + (EL_ZONE[zone] ?? '') + (ins ? ', ασφαλισμένη −' + ins + ' %' : '') + ')',
    tap: 'Τέλος ακίνητης περιουσίας ΤΑΠ (μέσω ΔΕΗ, εκτίμηση)',
    income: (rent: number) => 'Φόρος εισοδήματος για ενοίκιο ' + elEur(rent) + ' (κλίμακα 2026, μετά την έκπτωση 5 %)',
    net: 'Καθαρό ενοίκιο μετά τον φόρο',
    nNoneu: 'Αγοραστής εκτός ΕΕ: σήμερα πληρώνετε το ίδιο 3,09 %. Συντελεστής 15 % ανακοινώθηκε στις 6/9/2026 για αγορές από 1/7/2027 (όχι ακόμα νόμος). Τσεκάρετε το κουτάκι παραπάνω για να δείτε τη διαφορά.',
    nGvOk: 'Golden Visa: η αγορά καλύπτει το όριο της Χαλκιδικής (400.000 €, ένα ακίνητο ≥120 τ.μ.). Άδεια διαμονής για αγοραστή και οικογένεια, ανανεώσιμη ανά 5 έτη.',
    nGvSize: 'Golden Visa: η τιμή καλύπτει το όριο (400.000 €), αλλά το ακίνητο πρέπει να είναι τουλάχιστον 120 τ.μ.',
    nSurcharge: 'Συνολική αξία ακινήτων άνω των ~500.000 €: μπορεί να προστεθεί προσαύξηση ΕΝΦΙΑ 0,1–1 % στο υπερβάλλον.',
    nCgt: 'Μελλοντική πώληση: χωρίς φόρο υπεραξίας για φυσικά πρόσωπα έως 31/12/2026.',
  },
};

/** The form's words (labels, options, headings, the fine print) per language. */
const FORM = {
  en: {
    price: 'Purchase price (€)', ptype: 'Property',
    ptypes: [['resale', 'Resale (existing home)'], ['newsusp', 'New build – VAT suspended (3.09 % transfer tax)'], ['newvat', 'New build – with 24 % VAT']] as [string, string][],
    buyer: 'Buyer', buyers: [['eu', 'EU / EEA citizen'], ['noneu', 'Non-EU citizen (UK, Serbia, USA…)']] as [string, string][],
    sqm: 'Size (m²)', zone: 'Zone',
    zones: [['village', 'Inland village'], ['coastal', 'Coastal village / town'], ['premium', 'Premium seafront (Sani, Nikiti, Vourvourou…)']] as [string, string][],
    rent: 'Expected rent per year (€, optional)',
    r27: 'Apply the announced 15 % non-EU rate (planned from 1 July 2027, not yet law)',
    ins: 'Home insured against natural disasters (−20 % ENFIA)',
    not: 'Notary (scale) + VAT', law: 'Lawyer ~1 % + VAT', reg: 'Land registry ~0.5 %',
    oneoff: 'One-off costs when buying', total: 'Total on top of the price', budget: 'Total budget', annual: 'Every year',
    fine: 'Estimate for information only, based on the 2026 rules. Fees vary by notary, lawyer and property; ENFIA depends on the official zone price, age and floor. Confirm the figures with your accountant before you sign.',
  },
  el: {
    price: 'Τίμημα αγοράς (€)', ptype: 'Ακίνητο',
    ptypes: [['resale', 'Μεταχειρισμένο (υφιστάμενη κατοικία)'], ['newsusp', 'Νεόδμητο – αναστολή ΦΠΑ (3,09 % φόρος μεταβίβασης)'], ['newvat', 'Νεόδμητο – με ΦΠΑ 24 %']] as [string, string][],
    buyer: 'Αγοραστής', buyers: [['eu', 'Έλληνας ή πολίτης ΕΕ/ΕΟΧ'], ['noneu', 'Πολίτης εκτός ΕΕ (Βρετανία, Σερβία, ΗΠΑ…)']] as [string, string][],
    sqm: 'Εμβαδόν (τ.μ.)', zone: 'Ζώνη',
    zones: [['village', 'Χωριό στην ενδοχώρα'], ['coastal', 'Παραθαλάσσιο χωριό / κωμόπολη'], ['premium', 'Πρώτη γραμμή, premium (Σάνη, Νικήτη, Βουρβουρού…)']] as [string, string][],
    rent: 'Αναμενόμενο ετήσιο ενοίκιο (€, προαιρετικό)',
    r27: 'Εφαρμογή του ανακοινωμένου 15 % για αγοραστές εκτός ΕΕ (σχεδιάζεται από 1/7/2027, όχι ακόμα νόμος)',
    ins: 'Κατοικία ασφαλισμένη για φυσικές καταστροφές (−20 % ΕΝΦΙΑ)',
    not: 'Συμβολαιογράφος + ΦΠΑ', law: 'Δικηγόρος ~1 % + ΦΠΑ', reg: 'Κτηματολόγιο ~0,5 %',
    oneoff: 'Εφάπαξ έξοδα αγοράς', total: 'Σύνολο επιπλέον της τιμής', budget: 'Συνολικός προϋπολογισμός', annual: 'Κάθε χρόνο',
    fine: 'Εκτίμηση για ενημέρωση, με τους κανόνες του 2026. Οι αμοιβές διαφέρουν ανά συμβολαιογράφο, δικηγόρο και ακίνητο· ο ΕΝΦΙΑ εξαρτάται από την τιμή ζώνης, την παλαιότητα και τον όροφο. Επιβεβαιώστε τα ποσά με τον λογιστή σας πριν υπογράψετε.',
  },
};

/**
 * The notary's fee on the deed price, by the official sliding scale (Sergei 2026-11-30: «делай 1» — a flat 1 % overstated
 * it; e.g. €350,000 → about €2,570 + VAT instead of €3,500 + VAT). Each band's rate applies to the part of the price in it:
 * 0.8 % to €120,000 · 0.7 % to €380,000 · 0.65 % to €2,000,000 · 0.55 % to €4,500,000 · 0.45 % above. Copies and small
 * fees come on top. The bands are to be confirmed by the lawyer / accountant (the page says so).
 */
export function notaryFee(price: number): number {
  const bands: [number, number][] = [[120000, 0.008], [380000, 0.007], [2000000, 0.0065], [4500000, 0.0055], [Infinity, 0.0045]];
  let fee = 0, from = 0;
  for (const [to, rate] of bands) { if (price <= from) break; fee += (Math.min(price, to) - from) * rate; from = to; }
  return fee;
}

export function rentTax(r: number): number {
  const t = r * 0.95;
  let tax = 0, prev = 0;
  for (const [lim, rate] of [[12000, 0.15], [24000, 0.25], [35000, 0.35], [Infinity, 0.45]] as const) {
    if (t > prev) tax += (Math.min(t, lim) - prev) * rate;
    prev = lim;
  }
  return tax;
}

export type Result = {
  oneoff: [string, number][]; total: number; price: number;
  annual: [string, string][]; notes: ['ok' | 'warn', string][];
};

export function compute(v: Inputs, lang: CalcLang = 'en'): Result {
  const L = TX[lang];
  const p = v.price > 0 ? v.price : 0;
  const oneoff: [string, number][] = [];
  const notes: ['ok' | 'warn', string][] = [];
  let total = 0;
  if (v.ptype === 'newvat') {
    const vat = p * RATES.vat;
    oneoff.push([L.vat, vat]); total += vat;
    notes.push(['warn', L.nVat]);
  } else {
    const r = v.buyer === 'noneu' && v.rate2027 ? RATES.tt2027 : RATES.tt;
    const tt = p * r;
    oneoff.push([L.tt(r === RATES.tt2027), tt]); total += tt;
    if (v.ptype === 'newsusp') notes.push(['ok', L.nSusp(L.eur(p * RATES.vat - p * RATES.tt))]);
  }
  if (v.notary) { const n = notaryFee(p) * 1.24; oneoff.push([L.notary, n]); total += n; }
  if (v.lawyer) { const l = p * RATES.lawyer * 1.24; oneoff.push([L.lawyer, l]); total += l; }
  if (v.registry) { const g = p * RATES.registry; oneoff.push([L.registry, g]); total += g; }

  const z = RATES.enfia[v.zone] || RATES.enfia.coastal;
  const disc = v.insured ? (p <= 500000 ? 0.8 : 0.9) : 1;
  const lo = v.sqm * z[0] * disc, hi = v.sqm * z[1] * disc, tap = p * RATES.tap;
  const annual: [string, string][] = [
    [L.enfia(v.zone, v.insured ? (p <= 500000 ? '20' : '10') : null), L.eur(lo) + ' – ' + L.eur(hi)],
    [L.tap, L.eur(tap)],
  ];
  if (v.rent > 0) {
    annual.push([L.income(v.rent), L.eur(rentTax(v.rent))]);
    annual.push([L.net, L.eur(v.rent - rentTax(v.rent))]);
  }
  if (v.buyer === 'noneu' && !v.rate2027) notes.push(['warn', L.nNoneu]);
  if (p >= 400000 && v.sqm >= 120) notes.push(['ok', L.nGvOk]);
  else if (p >= 400000) notes.push(['warn', L.nGvSize]);
  if (p > 500000) notes.push(['warn', L.nSurcharge]);
  notes.push(['ok', L.nCgt]);
  return { oneoff, total, price: p, annual, notes };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The output parts, as HTML — used by the server render and by the browser. */
export function outputs(r: Result, lang: CalcLang = 'en') {
  const { eur, pct } = TX[lang];
  return {
    oneoff: r.oneoff.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${eur(b)}</td><td>${r.price ? pct(b / r.price) : ''}</td></tr>`).join(''),
    total: eur(r.total),
    totalpct: r.price ? pct(r.total / r.price) : '',
    budget: eur(r.price + r.total),
    annual: r.annual.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join(''),
    notes: r.notes.map(([c, t]) => `<span class="${c}">${esc(t)}</span>`).join(''),
  };
}

/** The whole calculator with the default results filled in. English keeps its markup byte for byte; another language
 *  marks the root with `data-lang`, which the browser reads to recompute in the same language. */
export function calcHtml(id = 'cc', lang: CalcLang = 'en'): string {
  const o = outputs(compute(DEFAULTS, lang), lang);
  const F = FORM[lang];
  const opt = (pairs: [string, string][], sel: string) =>
    pairs.map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<div class="calc" data-calc${lang === 'en' ? '' : ` data-lang="${lang}"`}>
<div class="c-in">
<label for="${id}-price">${esc(F.price)}<input id="${id}-price" type="number" data-k="price" value="350000" min="10000" step="1000" inputmode="numeric"></label>
<label for="${id}-ptype">${esc(F.ptype)}<select id="${id}-ptype" data-k="ptype">${opt(F.ptypes, 'resale')}</select></label>
<label for="${id}-buyer">${esc(F.buyer)}<select id="${id}-buyer" data-k="buyer">${opt(F.buyers, 'eu')}</select></label>
<label for="${id}-sqm">${esc(F.sqm)}<input id="${id}-sqm" type="number" data-k="sqm" value="120" min="20" step="5" inputmode="numeric"></label>
<label for="${id}-zone">${esc(F.zone)}<select id="${id}-zone" data-k="zone">${opt(F.zones, 'coastal')}</select></label>
<label for="${id}-rent">${esc(F.rent)}<input id="${id}-rent" type="number" data-k="rent" value="0" min="0" step="500" inputmode="numeric"></label>
<div class="c-chk">
<label for="${id}-r27" hidden><input id="${id}-r27" type="checkbox" data-k="rate2027"> ${esc(F.r27)}</label>
<label for="${id}-ins"><input id="${id}-ins" type="checkbox" data-k="insured" checked> ${esc(F.ins)}</label>
<label for="${id}-not"><input id="${id}-not" type="checkbox" data-k="notary" checked> ${esc(F.not)}</label>
<label for="${id}-law"><input id="${id}-law" type="checkbox" data-k="lawyer" checked> ${esc(F.law)}</label>
<label for="${id}-reg"><input id="${id}-reg" type="checkbox" data-k="registry" checked> ${esc(F.reg)}</label>
</div>
</div>
<div class="c-out">
<div><p class="c-lab">${esc(F.oneoff)}</p><table><tbody data-out="oneoff">${o.oneoff}</tbody></table>
<div class="c-tot"><span>${esc(F.total)}</span><span><span data-out="total">${o.total}</span> · <span data-out="totalpct">${o.totalpct}</span></span></div>
<div class="c-tot big"><span>${esc(F.budget)}</span><span data-out="budget">${o.budget}</span></div></div>
<div><p class="c-lab">${esc(F.annual)}</p><table><tbody data-out="annual">${o.annual}</tbody></table></div>
</div>
<div class="c-notes" data-out="notes">${o.notes}</div>
<p class="c-fine">${esc(F.fine)}</p>
</div>`;
}

/** Browser: wire every calculator on the page (each in the language its root names). */
export function wireCalculators(doc: Document) {
  doc.querySelectorAll<HTMLElement>('[data-calc]').forEach((root) => {
    const lang: CalcLang = root.dataset.lang === 'el' ? 'el' : 'en';
    const run = () => {
      const v: Record<string, unknown> = {};
      root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => {
        const k = el.dataset.k as string;
        v[k] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked
          : el instanceof HTMLSelectElement ? el.value : parseFloat(el.value) || 0;
      });
      const r27 = root.querySelector('[data-k=rate2027]')?.closest('label');
      if (r27) r27.hidden = v.buyer !== 'noneu';
      const o = outputs(compute(v as Inputs, lang), lang);
      for (const [k, html] of Object.entries(o)) {
        const el = root.querySelector(`[data-out=${k}]`);
        if (el) el.innerHTML = html;
      }
    };
    root.addEventListener('input', run);
    root.addEventListener('change', run);
    run();
  });
}
