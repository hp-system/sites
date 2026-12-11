// rw-bridge — loaded before Theo's scripts on every page (src/lib/theo.ts). Stage 1: it only marks the page.
// Later stages connect his pages to the CRM here, through our own /api routes, without editing his files:
// data paths (data/*.json) served by the server in his format, sign-in, favourites, saved searches, forms.
// Features the CRM does not have yet stay stubs: they send nothing and never say «sent» (D-20261211-SS-1).
window.RWBridge = { stage: 1 };
