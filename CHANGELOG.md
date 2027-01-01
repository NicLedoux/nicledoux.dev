# Changelog

All notable changes to this project are in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Old `nicledoux.com` addresses in lowercase, such as `/assets/portfolio/nasa_apod/`, go to the right page.
- Astro 7 site with React islands, TypeScript, and static output.
- Photo panel layout for the home, about, and contact pages. The overlay is at least 0.62 behind text.
- Full-width layout for the work page and the 404 page.
- Project collection with 5 featured and 5 archive projects.
- Homelab project card, linked to `NicLedoux/homelab` (D25).
- Self-hosted fonts: Newsreader, Inter Tight, and IBM Plex Mono.
- Responsive AVIF, WebP, and JPEG panel images. GPS and camera data are removed.
- The 2022 site at `/legacy/2022/`, with `noindex` and short links.
- Security headers and a Content Security Policy in `_headers`.
- Cloudflare Workers config for static assets on the `nicledoux.dev` custom domain.
- ESLint, Prettier, commitlint, husky, and lint-staged.
- Build-output tests (Vitest), browser and axe tests (Playwright), and Lighthouse CI.
- GitHub Actions pipeline: checks on each PR and push; deploy to `nicledoux.dev` on push to `main` through the `production` environment. Actions are pinned to commit SHAs.
- `/api/apod`: a Worker that gets NASA's Astronomy Picture of the Day from the new NASA API and caches each entry in Workers KV. It shows the most recent entry when NASA fails. A cron job stores each new entry.
- NASA Picture of the Day 2.0 at `/projects/nasa-apod/`: previous and next day, date box, arrow keys, full-size view, links to a date, and Surprise me. The Worker adds the picture and the share tags for each date.
- Limit of 120 API requests per minute for each visitor.
- Nic's portrait beside the introduction on the home page.
- Demo and Code links on the project cards. A click anywhere else on the card opens the first one.
- Pictures on all project cards: screenshots of the real apps, and a diagram for the homelab.
- The Mise card shows a pizza that Nic made and photographed.
- New NL logo in the menu panel and beside the name on project pages. It links home, in place of a Home link in the menu. New icons for browser tabs and phone home screens.
- Contact form at `/contact/` with a spam check, a limit of 5 messages per minute for each visitor, and a "message sent" page. The Worker emails each message and stores nothing. The email link stays.
- Dependabot: weekly grouped updates for npm packages and GitHub Actions.
- Mise 1.0, the class version, in the archive. It links to its release on GitHub, and the featured card is now Mise 2.0.

### Fixed

- The Mise card describes the live part correctly: alerts for new recipes, not live likes.
- The Photography Wall card says that the photos come from an Unsplash collection.
- The to-do list link in the 2022 site opens the GitHub repo. The old app is offline.
- The resume is the current one, with no phone number. The 2022 site links to the same file, and a test checks each published PDF.
- NASA Picture of the Day 1.0 loads pictures again. Its code did not change.
- Missing space before the Instagram link on the about page.
- Furniture World card now links to the 2022 emailer at `/legacy/furniture-world/` (D24).
- Wrong-case links in the 2022 site: `photography/` and `thumbs/wow.jpg`.

### Changed

- The sun is in the center of the photo on the home page.
- The photo on the work page is zoomed out, to show all of Mt St Helens and the meteor.
- Wider main column with larger text on the home page. The first project is a large card, and the others are in two columns (D31).
- Featured cards show a large picture: on top in a narrow column, at the side in a wide one. Archive cards keep the small picture (D30).
- The work page has the photo menu, like the other main pages. Its photo is Mt St Helens with a meteor.
- The photo panel is now a 320 px wide menu, with the email and social links at the bottom. The introduction shows one time, on the home page (D26).
- New bio on the home page.
- The photo overlay is dark only behind text.
- On phones, the photo header fills a third of the screen, not 45%.
- The Mise card has no wake-up note until the app is deployed.
- Dependabot pull requests skip the commit message check. Dependabot ignores TypeScript 7 until `@astrojs/check` supports it.

### Security

- The 2022 Photography Wall is gone from the site, because its JavaScript had an API key. The card and the old links go to the new app at `photos.nicledoux.dev`.
- `css-select`, `css-what`, and `domutils` use patched versions under `svgo` (5 alerts). They run only at build time.

### Removed

- A photo of another person (`fulls/14.jpg` and its thumbnail) and an old résumé with a phone number from the legacy copy.
- Level Ground from the legacy site (D16).
- Netlify config from the legacy copy.
