# rewize.com: old URLs → new site (redirect plan)

Checked on 2026-11-11 against the live `https://rewize.com/sitemap.xml` (2,437 URLs) and
`sitemap-categories.xml` (46), with every non-listing URL, the 49 listings not in our snapshot and 25 random
listings requested live (`curl`, no redirects followed): all 391 answered 200. The full map, one row per old URL, is
[`redirects/old-sitemap-2026-11-11.csv`](redirects/old-sitemap-2026-11-11.csv) (`old_url, status, new_url, note`).

**The new site keeps 2,421 of the 2,437 URLs exactly as they are.** It changes 16 with a 301, and keeps 8 pages
that the new design doesn't have yet. Nothing should 404.

| Old URLs | How many | New site |
|---|---:|---|
| `/akinito/<id>`, `/en/property/<id>` | 2,120 | same URL (property.html) while active; sold: section 4 |
| `/blog/<cat>/<slug>` 133, `/en/blog/<cat>/<slug>` 59 | 192 | same URL, all 192 found by slug in `data/blog.json` / `data/en/blog.json` |
| `/areas`, `/areas/<slug>` ×23, and `/en/…` | 48 | same URL |
| `/akinita/<kind>/<place>` (the 15 that stay) and `/en/properties/…` | 30 | same URL (seo.html) |
| `/blog/<cat>` ×5, `/en/blog/<cat>` ×4 | 9 | same URL (blog.html?cat=, own canonical since 2026-11-11) |
| `/`, `/akinita`, blog, company, contact, sell, prices, and `/en/…` | 14 | same URL |
| terms, privacy, `entoli-anathesis`, `entoli-upodeiksis`, and `/en/…` | 8 | same URL (legal.html, order.html, designed 2026-12-17) |
| place-only search pages and one duplicate kind (below) | 16 | **301** |

## 1. The 16 permanent redirects (301)

| Old | → New | Why |
|---|---|---|
| `/akinita/diamerismata-polisi/athina` | `/akinita/diamerismata/athina` | the same page: `diamerismata` is "apartments for sale" in the new site |
| `/en/properties/apartments-for-sale/athens` | `/en/properties/apartments/athens` | the same |
| `/akinita/kentro-thessalonikis` | `/areas/kentro-thessalonikis` | the area guide has its listings for sale and rent, prices and FAQ |
| `/en/properties/thessaloniki-city-centre` | `/en/areas/kentro-thessalonikis` | the same |
| `/akinita/thermi` | `/areas/thermi` | the area guide |
| `/en/properties/thermi` | `/en/areas/thermi` | the same |
| `/akinita/athina` | `/akinita/polisi/athina` | no guide for all of Athens; 92% of the catalogue is for sale |
| `/en/properties/athens` | `/en/properties/for-sale/athens` | the same |
| `/akinita/pylaia-panorama` | `/akinita/polisi/pylaia-panorama` | new municipal search page (Δήμος Πυλαίας-Χορτιάτη, 56 for sale) |
| `/en/properties/pylaia-panorama` | `/en/properties/for-sale/pylaia-panorama` | the same |
| `/akinita/peraia-thermaikos` | `/akinita/polisi/peraia-thermaikos` | new municipal search page (Δήμος Θερμαϊκού, 55 for sale) |
| `/en/properties/peraia-thermaikos` | `/en/properties/for-sale/peraia-thermaikos` | the same |
| `/akinita/glyfada` | `/akinita/polisi/glyfada` | new municipal search page (Δήμος Γλυφάδας, 17 for sale) |
| `/en/properties/glyfada` | `/en/properties/for-sale/glyfada` | the same |
| `/akinita/nea-smyrni` | `/akinita/polisi/nea-smyrni` | new municipal search page (Δήμος Νέας Σμύρνης, 3 for sale) |
| `/en/properties/nea-smyrni` | `/en/properties/for-sale/nea-smyrni` | the same |

Before switching: open Search Console → Performance → Pages and look at these 8 Greek URLs' clicks over the last
12 months. Any of them with real traffic should stay a page of its own ("Ακίνητα στη Γλυφάδα", sale and rent,
like the area guides) instead of being redirected.

Redirect straight to the final URL (one hop), keep the query string, and update every internal link and the sitemap
so nothing on the site points at an old URL.

## 2. URL forms (rules for the server)

| Request | Today on rewize.com | New site |
|---|---|---|
| `http://`, `www.` | 301 → `https://rewize.com/…` | keep |
| trailing slash `/akinita/` | 308 → `/akinita` | keep |
| `/blog`, `/en/blog` | 308 → `/blog/ola-ta-arthra`, `/en/blog/all-news` | keep |
| uppercase `/AKINITA` | 200 with canonical `/akinita` | 301 → lowercase (paths only; Greek blog slugs are already lowercase) |
| `/el`, `/el/<path>` (old language prefix) | 200 with canonical to the path without `/el` | 301 → `/` and `/<path>` |
| `/property/<id>` (old listing path) | 200 with canonical `/akinito/<id>` | 301 → `/akinito/<id>` |
| `/akinita?page=N` | 200, indexed, canonical to itself | keep, indexed, with real `<a href>` links between pages (rw-seo.js no longer noindexes `?page`) |
| `/akinita?<filters>` | | `noindex, follow`, canonical `/akinita` |
| unknown path, unknown listing id | 404 with `noindex` | keep (a real 404, never a 200 or a redirect to the homepage) |
| `/index.html`, `/index.php` | 404 | keep |

## 3. Greek and unusual slugs (test them on the new server)

- 15 Greek blog URLs have Greek letters in the path (`/blog/agorastis/προβλεψη-ακινητης-περιουσιας-2023`). The new
  server must route both the raw UTF-8 and the percent-encoded form to the same page, with the canonical in the same
  form as the sitemap.
- Slugs with `:` (`τιμη-σπιτιων:-πως-να-…`) and `+` (`7+1-συμβουλές-…`, `/en/blog/agent/7+1-tips-to-make-2024-your-year`):
  the `+` must stay a plus, never become a space.
- Article 56 has `<` in its slug (`προβλεψεις-για-την-αγορ<-ακινητων-…`, a typo for `α`). It answers 200 today but
  is not in the sitemap. Keep it working; if the slug is fixed, 301 the old one to the new.
- One English slug has a curly apostrophe (SEO-ARCHITECTURE.md section 6).

## 4. Listings that leave the catalogue

Today a listing that's gone answers 404 (`/akinito/5`, `/akinito/7000`). In the new site
(SEO-ARCHITECTURE.md section 5): sold or withdrawn listings stay up 90 days marked "Πωλήθηκε" with similar
listings (Offer `SoldOut`), then 301 to their `/akinita/<kind>/<place>` and leave the sitemap. Our 29/10 snapshot
and the live sitemap (lastmod 20/10) differ by 49 and 85 listings; that's the catalogue moving, not a URL problem.

## 5. What the new site adds (new URLs, nothing to redirect)

- `/akinita/<kind>/<place>` for every kind × place with 3 or more listings (indexed), not only today's 16. The
  sitemap should list exactly the indexed ones.
- `/akinita/stoudio/<place>` and the four municipal places above, as their own pages.
- `/blog/golden-visa`, `/en/blog/spiti-mou-2`: already live (noindex); in the new site a category is indexed when it
  has 3 articles or more in that language.
- `/list-property`, `/en/list-property`: live today, `noindex` today. Decide whether it should be indexed
  (SEO-ARCHITECTURE.md section 5 says yes); if so, add it to the sitemap.

## 6. Two things live today that the new site must keep

- **`https://rewize.com/llms.txt`** exists, generated by the server (updated 2026-11-11, with the latest listings).
  `site/llms.txt` is a proposal for its static part (facts, price method, citation line); merge the two and keep it
  generated.
- **`sitemap-categories.xml`** (the 23 search pages and their English pairs): keep the file name or 301 it to the new
  search-page sitemap, and submit the new sitemap index in Search Console on launch day.

## 7. Launch-day check

1. Crawl the old sitemap against the new server: every row of the CSV must answer its `status` (200 or one 301
   to `new_url`), never 404, never a chain.
2. Spot-check `http://www.rewize.com/akinito/2610`, `/el/akinita`, `/property/2610`, `/AKINITA`,
   `/akinita/glyfada`, a Greek blog slug percent-encoded, and the `7+1` article.
3. Search Console: submit the new sitemap; watch Pages → "Not found (404)" and "Page with redirect" for two weeks.
4. Export the backlinks (Search Console → Links, or Ahrefs) and check that every linked URL is in the CSV or
   answers 200; old URLs that are not in today's sitemap only show up there.
