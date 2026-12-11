# Changelog

All notable changes to this project are in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Astro 7 site with React islands, TypeScript, and static output.
- Photo panel layout for the home, about, and contact pages. The overlay is 0.62 behind text.
- Full-width layout for the work page and the 404 page.
- Project collection with 4 featured and 4 archive projects.
- Self-hosted fonts: Newsreader, Inter Tight, and IBM Plex Mono.
- Responsive AVIF, WebP, and JPEG panel images. GPS and camera data are removed.
- The 2022 site at `/legacy/2022/`, with `noindex` and short links.
- Security headers and a Content Security Policy in `_headers`.
- Cloudflare Workers config for static assets on the `nicledoux.dev` custom domain.
- ESLint, Prettier, commitlint, husky, and lint-staged.
- Build-output tests (Vitest), browser and axe tests (Playwright), and Lighthouse CI.
- GitHub Actions pipeline: checks on each PR and push; deploy to `nicledoux.dev` on push to `main` through the `production` environment. Actions are pinned to commit SHAs.
- Dependabot: weekly grouped updates for npm packages and GitHub Actions.

### Fixed

- Furniture World card now links to the 2022 emailer at `/legacy/furniture-world/` (D24).
- Wrong-case links in the 2022 site: `photography/` and `thumbs/wow.jpg`.

### Removed

- A photo of another person (`fulls/14.jpg` and its thumbnail) and an old résumé with a phone number from the legacy copy.
- Level Ground from the legacy site (D16).
- Netlify config from the legacy copy.
