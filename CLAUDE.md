# Warbox.org

**Almandine's Warbox** — Norbi's wargaming website aimed at an international audience. The site name is "Almandine's Warbox"; the domain is warbox.org. Set once in `src/consts.ts` (`SITE_OWNER` / `SITE_NAME` / `SITE_TITLE`) — never hardcode it in a component. Working language with Norbi is Hungarian (personal project), but the site itself is in English. CLAUDE.md files are always written in English (standing rule).

## Domain

- **warbox.org** — registered 2026-07-18, 1 years, auto-renew enabled
- Registrar and DNS: **Cloudflare**, but the records are **DNS-only (grey cloud)** — the apex resolves
  straight to the GitHub Pages IPs `185.199.108-111.153`. Nothing passes through the Cloudflare proxy,
  so edge features (auto-injected analytics, caching, WAF) do not apply. Verified 2026-07-22.

## Name

**Almandine's Warbox.** Norbi's preferred name was *Almandine's War Room*; "Warbox" was chosen
because warbox.org was the domain actually available. **Do not "correct" the site name to War
Room** — the mismatch is deliberate. The hero artwork he supplied still carries the old wording;
he is redrawing it.

## Project specification

Full spec agreed on 2026-07-19: see **[SPEC.md](SPEC.md)** — read it before any site work. Key decisions:

- **Astro** SSG, deployed to GitHub Pages via GitHub Actions from a new repo `Almandine/warbox` (custom domain moves there; DNS untouched)
- **Series-first hierarchy**: a series owns its games and its own material. `/series/` lists every
  series plus the full catalog; `/series/<series>/` is a series hub; `/series/<series>/<game>/` is a
  game hub. Resource pages — anything attached to a series or a game that isn't the companion
  spreadsheet (manual covers, timelines, maps, scenario lists) — hang off either level as
  `/series/<series>/<slug>/` or `/series/<series>/<game>/<slug>/`. Every internal link is built in
  `src/lib/urls.ts`; nothing hand-writes these paths. Full route list and data schemas: BLUEPRINT.md.
- Data-driven: one YAML per game (`src/data/games/`) drives the game list and game hub pages;
  `src/data/series.yaml` defines the series (name, order, accent colour, optional card image). One
  markdown file per resource in `src/content/resources/`, the `resources` content collection.
- v1 pages: Home (cover band + intro + series cards + Latest updates), Series index + series hubs +
  game hubs + resource pages, How-to guide, About, Contact (Formspree → contact@warbox.org via
  Cloudflare Email Routing)
- Design: light, understated military/tactical — warm paper, muted forest-green accent (field-manual feel; not garish). Analytics: Cloudflare Web Analytics.

## Development

The repo root **is** the site — `npm run dev` (port 4321), `npm run build`.

- **All colours come from `src/styles/global.css` `:root`.** Never write a literal `rgb()`/hex in a component; translucent variants use `rgb(from var(--token) r g b / <alpha>)`. One documented exception: the per-series `accent:` in `src/data/series.yaml`.
- **The map texture is a hex lattice**, defined once as `--tex-hex` / `--tex-hex-size` in `global.css`. Use those tokens; never hand-roll a grid in a component. The tile is an inline SVG, so its line colour is spelled out there rather than read from `--wg-ink` — the one duplication inside `global.css`, commented in place.
- Adding a game companion, a resource page, or a series is a data edit, never a code edit — see the runbooks in [README.md](README.md).
- **The AW logo** (Norbi's artwork, 2026-12-06) is `src/assets/brand/aw-logo.png` (cropped to its
  alpha box; the uncropped original lives in the WDS repo, `apps/picker/src/assets/aw_logo.png`). It is
  the header brand mark, the footer mark, and sits above the wordmark in the home cover band. The favicons `public/favicon-32.png`, `favicon-48.png` and
  `apple-touch-icon.png` (180 px, on the paper colour) are generated from it — regenerate all three if
  the logo changes. Keep it in `src/assets/brand/`, never `src/assets/cover/` (Cover.astro picks up
  anything there). The logo is steel blue on a green-accented palette; it is used as drawn, not recoloured.
- The home page cover band (`src/components/Cover.astro`) draws the wordmark until an image is
  dropped into `src/assets/cover/` — no code change, no path to register.
- `samples/` holds two design references and is **not** part of the site: `sample_website.html` (structure and interaction language) and `ChatGPT_prototype/` (a separate full implementation, source of the colour palette). `samples/ChatGPT_prototype/node_modules/` is large and git-ignored.
- Adding a page, route, or content collection: <https://docs.astro.build/en/guides/routing/>, <https://docs.astro.build/en/guides/content-collections/>

## Deployment

**Live at <https://warbox.org> since 2026-07-22.** Repo: `Almandine/warbox` (public). Every push to `main` rebuilds and republishes via `.github/workflows/deploy.yml` (~2 min).

- GitHub access: the **`alm-vops`** account is Norbi's AI-facing GitHub identity and has **Write** on this repo only. `Almandine` is his personal account and keeps admin — Pages, domain and secrets are his. Do not authenticate as `Almandine`.
- Pages source must be **GitHub Actions** (not "Deploy from a branch"). The `deploy` job fails with a 404 "Ensure GitHub Pages has been enabled" until it is set.
- `public/CNAME` keeps the custom domain sticky across deploys. DNS lives at Cloudflare and is already correct — do not touch it.
- The old `Almandine/Almandine.github.io` repo released the domain during the cut-over; it is now free to archive.

## Status

**MVP is live** (2026-07-22), since reorganised around series. Real content: two Modern Campaigns
companions (Danube Front '85, Middle East '67) with five screenshots each, and the Panzer Campaigns
manual cover — now a resource page at `/series/panzer-campaigns/manual-cover/` rather than a
standalone `/artwork/` page. Integrations all working: Formspree contact form, Cloudflare Email
Routing, Cloudflare Web Analytics.

The catalog also carries seed placeholder content so every route renders: seven more games
(France '40, Poland '39, Budapest '45, both Crusades books, Eagles Strike, Advance of the Reich)
listed as `status: planned`, and six placeholder resource pages alongside the real manual cover —
all carrying a visible draft note. `astro.config.mjs` redirects the URLs that were live before the
reorganisation (`/games/`, `/artwork/`, the two companion pages) to their new series-scoped homes.

No articles are published yet, so the Articles item is hidden from the nav automatically. The
collection, reading layout, RSS feed and `_template.md` are all in place for the first one.

**Knowledge base scaffolded (2026-08-01), no content yet.** A `knowledge` content collection
(`src/content/knowledge/`) holds general wargaming reference material — unit counter symbols, NATO
map symbols, order-of-battle structure across eras, terminology — independent of any series or
game. Reference-shaped (tables, short sections), unlike the long-form articles collection. Routes
`/knowledge/` and `/knowledge/<slug>/`; the nav item is hidden until the first non-draft entry
exists, same pattern as Articles. See the runbook in README.md.

**Redesign agreed and built 2026-11-06.** The site is the home of the WDS Scenario Picker; the
companions are second. Read the revised [SPEC.md](SPEC.md) before any site work — where it
disagrees with BLUEPRINT.md, SPEC wins (BLUEPRINT still describes the companion-only site).

- `/picker/` (`src/pages/picker/index.astro`) is the product page, and the home page opens with a
  Picker block. Both read the release from **`public/picker/latest.json`** through
  `src/lib/picker.ts` — a release edits that one file, never a page. The Download button links
  `zip_url` when present, else `download_url` (the bit.ly link of the pre-GitHub-Releases era).
- **The WDS Adjutant is not released and must not be on the site** until Norbi says so. Its page, lib
  and update feed are parked in `unpublished/adjutant/`. They went live by accident on 2026-12-11
  (local-only commits on `main` were carried out by a later push) and were taken down the same day.
  Every push to `main` deploys, so keep unreleased work on a branch. To publish: `git mv` the three
  files back to `src/pages/adjutant/index.astro`, `src/lib/adjutant.ts` and
  `public/adjutant/latest.json`; restore the nav item (`src/consts.ts`, and the slice in
  `Header.astro`) and the contact topic; create the `adjutant-v<version>` GitHub Release first.
- A **beta** Picker is offered by `src/data/picker-beta.json` (`null` = no beta) as a section on
  `/picker/#beta`. No Picker build reads it, so nobody is notified; never put a beta in `latest.json`.
  Steps: SPEC.md, "A Picker beta".
- **Never move or rename `public/picker/latest.json`, `public/picker/blitz/` or the
  `?about=picker` value in `src/pages/contact.astro`** — shipped Picker builds have those URLs baked in.
- Supported games: `src/data/picker-games.json` + `src/assets/picker/covers/` are generated by the
  WDS repo's `tools/warbox_site/sync_picker_games.py --to <this repo>`. Never hand-edit them.
  A cover missing on the site usually means the file in WDS `data/covers/` is not named after
  the game id (the JSON stem) — rename it there and re-run the sync.
- Each cover on `/picker/` links to the game's WDS store page. `src/data/picker-store-links.json`
  (hand-kept, not generated) maps game id → product handle on <https://wargameds.com/products/>;
  a mod maps to its base game. A new game from the sync needs a line there, else its cover is
  shown unlinked. Handles: `https://wargameds.com/products.json?limit=250`.
- Screenshots: a file named after a slot in `SCREENSHOT_SLOTS` (`src/lib/picker.ts`) dropped into
  `src/assets/picker/screenshots/` replaces that placeholder; `scenario-table` is also the home
  page's picture. No code change.
- The Picker page copy is final (DRAFT note removed 2026-12-06).

## Links page — 2026-12-06

`/links/` (`src/pages/links.astro`) lists external links in groups from `src/data/links.yaml`
(sorted by `order`), opened by a featured band for Norbi's Facebook group, *Almandine's Wargame
Tools* (`FACEBOOK_GROUP_URL` in `src/consts.ts`). It sits in the nav between Scenario Picker and
About, and in the footer. Adding a link is a data edit (README runbook). warhistory.org and
strategyandwargaming.com have no `description:` yet — Norbi will write those lines himself; do
not invent them.

## Companions (unpublished) — 2026-12-05

**The site carries only the WDS Scenario Picker for now** (Norbi, 2026-12-05). The companion section
— the `/series/` tree, both Excel companions, the Panzer Campaigns manual cover and the How-to-use
guide — is off the site: no page, nav item, footer link, home-page band, contact topic or download.
Nothing was deleted; it is switched off:

- `PUBLISH_COMPANIONS = false` in `src/lib/resources.ts` makes `getGames()`, `getResources()` and
  `getVisibleSeries()` return nothing, in dev and production alike.
- `src/pages/series/_index.astro` and `src/pages/_how-to-use.astro` carry a `_` prefix, so Astro
  does not build them.
- The `.xlsx` / PDF downloads moved from `public/downloads/` to `unpublished/downloads/`
  (anything in `public/` ships whether linked or not).
- Every formerly live companion URL redirects to `/` (`astro.config.mjs`).

The home page's stat band now reads from the Picker's own data (version, games with scenario
data, WDS series, release date). Open items 2, 3, 4, 6, 7 below concern the unpublished section
and are dormant until it returns.

To bring the section back:

1. Set `PUBLISH_COMPANIONS = true` in `src/lib/resources.ts`.
2. `git mv unpublished/downloads public/downloads`.
3. Rename `src/pages/series/_index.astro` → `index.astro` and `src/pages/_how-to-use.astro` →
   `how-to-use.astro`.
4. In `astro.config.mjs`, delete the `/series/...` and `/how-to-use/` redirects (a redirect and a
   page at the same URL collide) and point the older `/games/`, `/artwork/`, `/manual-cover/` ones
   back at their `/series/` pages.
5. Put the Companions item back into `NAV` (`src/consts.ts`, and `NAV.slice(0, 3)` in
   `Header.astro`), the Companions / how-to / Series links into `Footer.astro`, the companion copy
   into Home, About and Contact, and the old tagline / description. `git log` on 2026-12-05 has
   the exact diff.

The "Status" section above describes the site before this change.

## Open items

Carried forward deliberately — do not quietly drop these.

1. **Cover image — done 2026-11-21, replaced 2026-12-06.** `src/assets/cover/hexes-units-on-map.png`
   (Norbi's artwork — the unit hexes laid over a blurred campaign map, from his
   `inbox/WDS FB-background-3.png`; it replaced the plain-ground `hexes-units-of-different-eras.png`,
   which stays in git history; no "War Room" wording) fills the right of the home cover band
   (redesign 2026-12-06, "option A": big WARBOX wordmark in its own left column, sized to that
   column so it never overlaps the unit hexes; the picture is anchored right, cropped and faded
   only on its map-only left strip; stacked on phones), and is every page's `og:image`
   (flattened onto the paper colour in `Base.astro`). The old `inbox/main_image.png` is retired.
2. **The manual cover carries WDS branding.** `/series/panzer-campaigns/manual-cover/` publishes a
   cover headed "Wargame Design Studio · Panzer Campaigns · User Manual", set in their own styling.
   It is fan art for a game Norbi owns, non-commercial, and the page states it is not official — but
   it is another company's name and trade dress. Norbi was told; he may want to clear it with WDS.
   Raise it again if Panzer Campaigns' series material grows.
3. **Screenshots show Hungarian dates.** The scenario tracker images render dates as
   `10 június 1985`, which reads as a bug on an English-language site. Norbi will re-export them
   with an English locale; replace the files in `src/assets/screenshots/<game-id>/` when he does.
4. **Companion versions are unset.** Both game YAMLs omit `version:`. The Danube Front source file
   was named `v06`; Middle East had none. Left blank rather than guessed — ask Norbi.
5. **No DRAFT note on the live site** since 2026-12-06 (Norbi's call): Picker, About and Contact
   are final copy. Contact's note shows only if `FORMSPREE_ID` is unset. The unpublished
   How-to-use page keeps its note. About's "How it started" is Norbi's own text; do not invent
   biography.
6. **Series cards have no pictures.** All four draw the monogram placeholder. Norbi wants a picture
   per series (a German panzer on the Panzer Campaigns card, and so on) — one file into
   `src/assets/series/<id>/`, named in `image:` in `src/data/series.yaml`.
7. **The placeholder copy is not Norbi's.** The seven planned games and six placeholder resource
   pages carry descriptions written for this build. The campaign facts were checked against WDS and
   the usual references, but the wording is a stand-in — he should read it and make it his.
8. **Optional:** archive the old `Almandine/Almandine.github.io` repo, now that it has released the
   domain.
9. **Picker screenshots — done 2026-11-21**, seven of them in `src/assets/picker/screenshots/`.
   The `blitz-balance` slot still has no image; it is simply left out until one arrives. The
   `my-files` shot's folder-path line is blurred (Norbi's request, 2026-11-21).
10. **Box art on the site** — Norbi is confirming the website use with WDS (expects no objection).
    Once confirmed, the legal line may add "shown with permission".

From the review of 2026-11-14 (checked on the live site that day). Norbi's decision: do all three.

11. **`/picker/` and the home hero — done 2026-12-06.** Screenshots arrived (item 9) and the DRAFT
    note is gone. Rule kept: never render an empty placeholder box on the live build; hide a
    gallery or picture slot that has no image.
12. **Companion-only wording — done 2026-11-21.** About rewritten (what Warbox is, the Picker
    first; the biography is still Norbi's to write, DRAFT note kept). Home "What you will find"
    cards now list only what is published (Picker, companions, printable material), and the
    "Last update" stat takes the newest of the companion dates and latest.json's `released`.
    The Picker screenshot thumbnails are full colour (no greyscale-until-hover) at Norbi's request;
    the companion cards and screenshot strip keep the greyscale effect.
13. **Placeholders — done 2026-11-21.** `npm run build` leaves out `status: planned` games and
    `draft: true` resources entirely (pages, cards, counts, sitemap); `npm run dev` still shows
    them. One switch, `SHOW_UNFINISHED` in `src/lib/resources.ts`; read games and resources via
    `getGames()` / `getResources()`, never `getCollection`. A series with nothing published
    (today Squad Battles, Sword & Siege) gets no card, hub page or footer link
    (`getVisibleSeries()`); Panzer Campaigns shows only the manual cover. No redirect points at a
    hidden page. To publish a placeholder: set the game `available` or drop the resource's `draft`.