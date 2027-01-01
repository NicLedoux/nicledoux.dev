# Changelog

All notable changes to this project are in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Decision D37: the work page photo is zoomed out on desktop.
- Decision D36: nicledoux.com is retired and redirects to nicledoux.dev.
- Decision D35: the Photography Wall moves to `photos.nicledoux.dev`, with its key on a Worker.
- Decision D34: project cards have Demo and Code links.
- Decision D33: the logo links home, and the menu has no Home link.
- Decision D32: the contact form sends from `website@nicledoux.dev`. Email Sending does not change the Proton mail records (V7).
- Contact form design (§3h) updated to match the build: hidden field name, body limit of 80 KB, load on focus only, and form code of 2 KB or less.
- Finding: `nicledoux.dev` has two SPF records. The old Namecheap record must go.
- Decision D31: a wider column, a large first project, and two columns of cards.
- New Mise fix M8: clean the recipe data before launch (photos, test recipes, author names).
- Decision D30: featured cards show a large picture. The Mise picture is from a local copy with sample recipes, until the app is live.
- Decision D29: the work page has the photo menu. Project pages keep the top bar.
- Decision D28: the 2.0 viewer uses NASA's image resizer. The Cloudflare Images route is dropped. New JavaScript and LCP limits for this page.
- Decision D27: details of the APOD Worker found during the build (media types, today before NASA posts, cron times, rate limit, error body).
- Finding: NASA lost the pictures of many early entries. In a sample of 400 entries, all 25 from 1995 and 12 of 25 from 1996 have only a generic thumbnail.
- Decision D26: the photo panel is a menu, 20rem wide instead of 40%. The name and pitch show one time, in the home column. The overlay follows the text blocks.
- Decision D25: the homelab is a featured project, second after Mise.
- Decision D24: Furniture World client branding may be shown. The 2022 emailer is published in the legacy copy. Resolves Q1.
- Domain and repo (D21): the new site moves to a new repo `NicLedoux/nicledoux.dev` and lives at `nicledoux.dev`. Mise moves to `mise.nicledoux.dev`. At cutover, `nicledoux.com` redirects every path to `nicledoux.dev`. D0 and D19 are superseded.
- Contact email (D22): the form and the mailto link use `info@nicledoux.dev`.
- Photo overlay changed from 35% to a gradient with 62% behind text. Model `spec/calc/overlay_contrast.py` showed 35% fails WCAG AA on bright pixels (2.20:1).
- Root cause of the APOD failure updated: NASA retired the legacy API (archived 2026-12-01). The new upstream is `apod-basic` on science.nasa.gov.
- The `NASA_API_KEY` secret is no longer needed.
- `fulls/14.jpg` is removed from the photo list because it shows another person.
- Corrected the file numbers in the panel photo list: Mt Hood is `fulls/10.jpg`, lighthouse is `fulls/6.jpg`.
- Checked constraints V1 to V3. Static assets do not use the Worker request limit. Cloud Run domain mapping is still in Preview, so the Mise domain route is open as D9.
- The APOD cache moved from MongoDB Atlas to Workers KV (result of D3).
- Corrected finding S1: the committed `DATABASE_URL` points to a local MongoDB and has no password. Only the `JWT_SECRET` is a real secret, and Mise is not deployed.

### Added

- Repo settings for `NicLedoux/nicledoux.dev` (§3e-repo): ruleset on main, production environment, scoped Cloudflare token, Dependabot, secret scanning, CodeQL.
- D23: keep `contact@nicledoux.com`; forward it to `info@nicledoux.dev` with Cloudflare Email Routing.
- Contact form (§3h, D20, B9): native form POST to a Worker, Turnstile bot check, plain text email with Reply-To. 19 tests. Open question Q3 on email delivery.
- Draft 0.1 of the BluePrint specification for the v2 site.
- Survey of the old site, the CS618 workflows, and the Mise app.
- Root cause evidence for the NASA APOD failure: the upstream API timed out (HTTP 503), and the old code had no cache or error path.
- Decision D1: Mise stays a separate app at `mise.nicledoux.com` in its own repo.
- Decision D2: the portfolio uses Astro with React islands.
- Decision D3: split hosting. The portfolio and the APOD API go on Cloudflare Workers. Mise goes on Google Cloud Run. Netlify retires after cutover.
- Decision D4: featured projects are Mise, NASA APOD, Furniture World Emailer, and the Photography Wall. Four older projects go in an archive.
- Decision D5: old projects get a case study page and their original app, unchanged, under `/legacy/`. The CRUD To-Do gets a case study only.
- Decision D6: the APOD service caches entries in Workers KV, uses an 8 s timeout, pre-fills today's entry each day, and offers a random cached entry when NASA fails.
- Model `spec/calc/apod_cache_size.py`: the full APOD archive needs at most 41 MB of KV (4.1% of the Free limit).
- Decision D7: NASA APOD 2.0 is a featured project with 5 new features. APOD 1.0 stays as a legacy entry and uses the same `/api/apod` contract.
- Decision D8: APOD 2.0 work uses branch `feature/apod-v2` from `react-rebuild`, created at compile.
- Decision D9: `mise.nicledoux.com` uses a Cloudflare Worker proxy to Cloud Run, with one origin for pages, API, and Socket.IO.
- Decision D10: the photo panel design. Four themed directions were rejected as unprofessional.
- Model `spec/calc/photo_panel_resolution.py`: the old 1480 x 868 photos are too small for the panel on Retina screens.
- Decision D11: the whole old site stays at `/legacy/2022/`, unchanged and not indexed. Short links point to the old apps inside it.
- The panel photo list: 3 photos (home, about, contact).
- Nic confirmed that he took all six panel photos.
- Decision D12: project pages lead with screenshots or the live app. The photo panel shows only on home, about, and contact.
- Received six high-resolution originals. All are sharp enough for the panel on large Retina screens.
- Decision D13: panel photos are Cholla (home), Mt Hood sunrise (about), and Teton barn (contact).
- Reviewed the portfolio pipeline (§3e) and its 13 tests. Added commit lint (Conventional Commits) in CI and in a local hook.
- Decision D14: the Worker reads `apod-basic` and maps it to the legacy field shape. Added browser cache rules.
- Reviewed the APOD Worker (§4d) and its 25 tests.
- Decision D15: per-date share tags from the Worker (HTMLRewriter); the island sets the tab title.
- Reviewed the APOD 2.0 UI (§4e): 20 UI tests and 7 share-metadata tests.
- Reviewed the Mise pipeline and deployment (§3f) and its 15 tests.
- Decision D16: Level Ground is removed.
- Decision D17: WCAG 2.2 AA and Lighthouse budgets, checked by Lighthouse CI and axe on each PR.
- Model `spec/calc/lcp_budget.py`: the mobile LCP image must be 120 KB or less.
- Resolved V4: Cloudflare Images (5,000 free transforms/month) resizes NASA images.
- Reviewed design and content (§3g) and its 20 tests.
- Finding: the APOD API gives one full-size image. NASA's image host has undocumented 1280 px and thumbnail renditions; the Worker uses them as the resize source and the placeholder, with hdurl as fallback.
- APOD image loading rule: blurred thumbnail first, then a screen-sized image; the full original only in the HD view.
- Draft of security and operations (§7a): headers and CSP, Worker input and SSRF rules, one rate limit rule, Mise fixes M1 to M7, account hardening, monitoring, budget alert, and backups.
- Review complete for all 6 sections. The spec is at status REVIEWED 1.0, with the compile gate in §6.
- Decision D18: Nic accepted defaults Q1 and Q2 and started Phase 1.
- Decision D19: `main` stays on Netlify until cutover; phases merge into `react-rebuild`; test deploys go to workers.dev.
- Decision D0: the v2 work uses the `react-rebuild` branch.
- Security findings S1 (committed `.env` in the Mise repo) and S2 (long-lived GCP key in CS618 CD).

### Removed

- The CRUD To-Do live demo on Fly.io. Nic deleted the app and the account. The project stays as a case study.
