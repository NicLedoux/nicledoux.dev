# nicledoux.dev (portfolio v2) — BluePrint Specification

Status: REVIEWED 1.0 (all 6 sections reviewed 2026-12-11; specification mode, no code)
Date: 2026-12-11

## 1. Brief Trace

Each brief item must be met, or dropped in a recorded decision.

| ID | Brief item | Status |
|----|------------|--------|
| B1 | Modernize the portfolio site that shows Nic's work | Open |
| B2 | Stack: MERN, or a more modern option | Decided (D2): Astro + React islands; Node/Express + MongoDB for the API |
| B3 | A unique look. Not the generic "AI website" look. Not too strange. | Decided (D10): photo panel layout, restrained type and color |
| B4 | GitHub Actions CI/CD to Google Cloud, like CS618 | Decided (D3): Mise uses the CS618 pattern on Cloud Run. The portfolio uses GitHub Actions to Cloudflare. |
| B5 | Show the old projects that exist | Decided (D4, D16): 4 featured, 4 in archive; Level Ground removed |
| B6 | Fix the NASA APOD app | Decided (D6): KV cache, 8 s timeout, daily pre-fill, random fallback |
| B7 | Modernize the NASA APOD UI | Decided (D7): APOD 2.0 with features 1-5; 1.0 kept as legacy |
| B8 | Include the Mise recipe app from class | Decided (D1): own app at `mise.nicledoux.dev`, linked from the portfolio |
| B9 | Keep a working contact form (added 2026-12-11; the 2022 form used Netlify Forms) | Decided (D20): Worker + Turnstile + `send_email`; sends to `info@nicledoux.dev` (D22) |

## 2. Current State (Survey)

```blueprint
System OldSite {
  repo: "github.com/NicLedoux/NicLedoux.com",
  type: "static HTML5 UP template + jQuery",
  hosting: "Netlify (git push -> auto deploy)",
  edge: "Cloudflare in front of nicledoux.com (response header server: cloudflare)",
  serverless: [netlify/functions/apod.js -> GET /api/apod],
  sections: [Intro, Portfolio, About, Contact],
  projects: [
    PhotographyWall,     // assets/portfolio/Photography
    CrudTodoList,        // external: crud-todotasks-demo.fly.dev
    FurnitureWorldEmailer,
    NasaApod,            // assets/portfolio/NASA_apod
    WowOwenWilson,       // assets/portfolio/wow
    CocktailSearch,
    LevelGround          // in assets, not linked from index
  ]
}

System CS618Reference {
  workflows: [backend-ci.yaml, fontend-ci.yaml, cd.yaml],
  ci: "Node 24, npm install, lint, test (backend) / build (frontend) on push + PR to main",
  cd: "push to main -> build Docker images -> Docker Hub -> deploy-cloudrun (backend, then frontend)",
  auth: "google-github-actions/auth with credentials_json (long-lived service account key)"
}

System Mise {
  repo: "github.com/NicLedoux/mise",
  stack: "MongoDB, Express, React (Vite, SSR entry-server.jsx), Node",
  features: [JWT auth, recipe CRUD, likes, sort by popularity, Socket.IO events],
  tests: "Jest (backend/src/__tests__/recipes.test.js)"
}
```

## 3. Architecture (D2, D3)

```blueprint
Repo NicLedouxSite {        // github.com/NicLedoux/nicledoux.dev (new repo, D21), branch main
  web:  "Astro site (static pages; React islands only where needed)",
  apod: "Cloudflare Worker route /api/apod: NASA proxy + cache in Workers KV",
  host: "Cloudflare Workers (static assets + Worker), domain nicledoux.dev; nicledoux.com redirects here (D21)",
  deploy: "GitHub Actions: lint, test, build on push + PR; wrangler deploy on push to main"
}

Repo Mise {                 // github.com/NicLedoux/mise (D1)
  stack: "MongoDB Atlas, Express, React (SSR), Node",
  host: "Google Cloud Run, domain mise.nicledoux.dev (domain mapping, supported US region)",
  secrets: "Google Secret Manager (new JWT_SECRET, DATABASE_URL)",
  deploy: "GitHub Actions: lint, test on push + PR; build image -> Artifact Registry -> Cloud Run on push to main",
  auth_to_gcp: "Workload Identity Federation (no JSON key in secrets)"
}

Retire Netlify {            // after cutover is verified
  remove: [netlify.toml, netlify/functions]
}
```

Reasons:
- Astro sends little JavaScript for content pages. This gives freedom for a custom design without a framework template look.
- React islands keep the React skills visible.
- Cloudflare already serves nicledoux.com. Static assets have no cold start.
- Cloud Run matches the CS618 workflow and runs the Node server, Socket.IO, and SSR that Mise needs.
- The portfolio does not need MongoDB. The APOD cache uses Workers KV.

Constraints checked on 2026-12-11:
- V1 (Cloudflare proxy and Cloud Run): Google's docs warn that a CDN proxy can block certificate checks. For Cloudflare, "Always use HTTPS" must be off. Community guides: use DNS-only (grey cloud) for `mise` while the certificate is issued.
- V2 (Free plan request limit): static asset requests are free and unlimited. They do not count toward the 100,000 per day limit. Only Worker calls count (here: `/api/apod`). Do not use `run_worker_first` for asset paths, because on Free those requests return 429 after the limit.
- V3 (domain mapping regions): us-central1, us-east1, us-east4, us-west1 (plus Asia and Europe regions). Status: Preview. Google says it is "not recommended for production services".
- Resolved by D9: `mise.nicledoux.dev` uses a Cloudflare Worker proxy (see §3b).

## 3b. Mise Edge Proxy (D9)

This section moves to the Mise repo's own spec at compile. It lives in `NicLedoux/mise` and deploys with the Mise pipeline (D1).

```blueprint
Worker MiseProxy {
  route: "mise.nicledoux.dev/*",   // Cloudflare proxied (orange cloud), Always use HTTPS on
  upstreams: {
    backend:  "https://<mise-backend>.run.app",    // Express + Socket.IO
    frontend: "https://<mise-frontend>.run.app"    // SSR server (server.js)
  },
  routing: [
    "/api/*"       -> backend,     // existing routes use the /api/v1 prefix
    "/socket.io/*" -> backend,     // WebSocket upgrade passed through
    "/*"           -> frontend
  ],
  headers: {
    set: [X-Forwarded-Host: "mise.nicledoux.dev", X-Forwarded-Proto: "https"],
    keep: [Authorization, Cookie, Content-Type]
  },
  timeout: "30 s per upstream request",
  errors: { upstream_down: "502 with a small HTML page and a link back to nicledoux.dev" }
}

Config MiseBuild {
  VITE_BACKEND_URL: "https://mise.nicledoux.dev/api/v1",
  VITE_SOCKET_HOST: "https://mise.nicledoux.dev"
  // Same origin for pages, API, and socket -> no cross-origin calls in the browser.
}

Config MiseCloudRun {
  region: "us-central1",
  backend: { min_instances: 0, max_instances: 1 },
  // max 1: Socket.IO keeps state in memory. More instances need a shared adapter.
  data: "MongoDB Atlas free cluster on Google Cloud, region near us-central1",
  secrets: [JWT_SECRET (new), DATABASE_URL] in Google Secret Manager
}

Security MiseHardening {
  // Found in backend/src/app.js: cors() with no options, Socket.IO cors origin '*'.
  cors origin: "https://mise.nicledoux.dev only",
  socket origin: "https://mise.nicledoux.dev only",
  run.app URLs: "public, but only the Worker links to them"
}
```

## 3e. Portfolio Pipeline (reviewed 2026-12-11)

```blueprint
Pipeline PortfolioCI {
  on: [push, pull_request] to main,
  jobs: {
    commits: "PR only: commitlint on each commit from base to head (@commitlint/config-conventional, same as CS618 and Mise)",
    check:  [npm ci, eslint, prettier --check, astro check (types)],
    test:   "vitest: Worker unit tests (APOD scenarios, §4a) + link checker on new pages; legacy short links must resolve",
    build:  "astro build -> dist/ (includes /legacy/2022/, _redirects, _headers)",
    deploy: "push to main only, after commits + check + test + build pass: wrangler deploy"
  },
  local hooks (husky): {
    commit-msg: "commitlint",
    pre-commit: "lint-staged: prettier --write + eslint --fix on staged files"
  },
  commit lint scope: "new commits only; old history is not conventional and stays as is",
  secrets: {
    CLOUDFLARE_API_TOKEN: "scoped to Workers edit on this account only",
  },
  preview: "each PR gets a Workers preview URL",
  rollback: "wrangler rollback to the previous version"
}

Tests PortfolioCI {
  1. A PR with an ESLint error fails check and does not deploy.
  2. A PR with a failing Worker test fails test and does not deploy.
  3. A green push to main deploys; nicledoux.dev serves the new build within 5 min.
  4. A PR gets a working preview URL; production does not change.
  5. No broken internal links in new pages; each /legacy/<slug>/ link resolves.
  6. /legacy/2022/assets/portfolio/photography/ redirects to Photography/.
  7. Responses under /legacy/* have X-Robots-Tag: noindex.
  8. Secret scan: no CLOUDFLARE_API_TOKEN value in dist/ or in commits.
  9. wrangler rollback restores the previous version.
  10. After cutover, every nicledoux.com URL returns 301 to the same path on nicledoux.dev; Netlify is off only after 3 and 5 pass on production.
  11. A PR with a commit message "updated stuff" fails the commits job.
  12. A PR with only "feat: ..." / "fix: ..." style messages passes the commits job.
  13. Locally, git commit -m "updated stuff" is rejected by the commit-msg hook.
}
```

### 3e-repo. Repo Settings: NicLedoux/nicledoux.dev (D21)

```blueprint
Repo Settings {
  create: {visibility: public, initialize: "empty (no README, .gitignore, or license)", default_branch: main},
  merges: {allow: ["squash"], squash_title: "PR title", delete_head_branch: true, auto_merge: on},  // merge from the terminal: gh pr merge --squash --auto
  features: {issues: on, wiki: off, projects: off, discussions: off, pages: off},
  ruleset "main": {
    targets: [main],
    rules: [
      "require a pull request; 0 approvals (one person; CI is the reviewer)",
      "require status checks: check, commits (after the first CI run creates them)",
      "require the branch to be up to date before merge",
      "block force push; block delete; require linear history"
    ],
    bypass: "none"
  },
  actions: {
    allowed: "NicLedoux + select: actions created by GitHub only (the workflow uses only actions/*; wrangler runs through npx)",
    pinning: "require actions pinned to a full commit SHA; Dependabot updates the SHAs",
    workflow_token: "read-only by default",
    actions_create_pull_requests: off
  },
  environment "production": {
    deployment_branches: [main],
    secrets: {CLOUDFLARE_API_TOKEN},
    variables: {CLOUDFLARE_ACCOUNT_ID}
  },
  security: {
    dependabot_alerts: on, dependabot_security_updates: on,
    dependabot_version_updates: ".github/dependabot.yml (npm + github-actions, weekly, grouped)",
    secret_scanning: on, push_protection: on,
    code_scanning: "CodeQL default setup (JavaScript/TypeScript)",
    private_vulnerability_reporting: on
  }
}

Token CloudflareApiToken {
  start_from: "Edit Cloudflare Workers template",
  scope: {account: "Nic's account only", zone: "nicledoux.dev only"},
  ttl: "1 year; renew by calendar reminder",
  never: ["Global API Key", "all zones", "stored in the repo"]
}

Secrets NotInGitHub {
  TURNSTILE_SECRET: "wrangler secret put (Phase 2), set by Nic",
  reason: "the Worker reads it at run time; CI does not need it"
}
```

## 3f. Mise Pipeline and Tests (reviewed 2026-12-11)

Moves to the Mise repo's own spec at compile.

```blueprint
Pipeline MiseCI {
  on: [push, pull_request] to main,
  jobs: {
    commits:  "PR only: commitlint (config already in the repo)",
    backend:  [npm ci, lint, jest with in-memory MongoDB (globalSetup.js; confirm at compile)],
    frontend: [npm ci, lint, vite build],
    deploy (main only, after all pass): [
      "auth: Workload Identity Federation (no JSON key)",
      "build + push backend image -> Artifact Registry, tag = commit SHA",
      "deploy Cloud Run mise-backend",
      "build + push frontend image (VITE_BACKEND_URL, VITE_SOCKET_HOST = mise.nicledoux.dev)",
      "deploy Cloud Run mise-frontend",
      "wrangler deploy MiseProxy",
      "smoke test: GET https://mise.nicledoux.dev/api/v1/recipes -> 200"
    ]
  },
  service account: "least privilege: Cloud Run deploy, Artifact Registry write, Secret Manager accessor",
  portfolio card note: "May take a few seconds to wake up"
}

Tests MiseDeploy {
  1.  GET / -> server-rendered recipe list (HTML from mise-frontend).
  2.  GET /api/v1/recipes -> JSON from mise-backend.
  3.  Socket.IO connects over WebSocket via /socket.io/; a like shows in a second browser within 2 s.
  4.  Login, refresh -> still logged in (Authorization passes through).
  5.  Backend down -> proxy 502 page with a link to nicledoux.dev.
  6.  API call with Origin https://evil.example -> refused.
  7.  Socket.IO from another origin -> refused.
  8.  Token signed with the old committed JWT_SECRET -> rejected.
  9.  No .env in the repo; secret scan passes.
  10. No JSON service account key in the repo or GitHub secrets.
  11. PR with a failing Jest test -> no deploy.
  12. Merge to main -> both services + proxy deploy; smoke test passes.
  13. Images tagged with commit SHA; rollback to the previous revision works.
  14. No traffic -> both services scale to zero.
  15. mise-backend never runs more than 1 instance.
}
```

## 3a. Projects (D4)

```blueprint
Collection Projects {
  featured: [Mise, Homelab, NasaApod2, FurnitureWorldEmailer, PhotographyWall],
  archive:  [NasaApod1, CocktailSearch, WowOwenWilson, CrudTodoList],
  removed:  [LevelGround],   // D16: a theme, not Nic's own project

  // Link check, 2026-12-11
  status: {
    CrudTodoList: "live at crud-todotasks-demo.fly.dev (HTTP 200)",
    old static apps: "load on nicledoux.dev under /legacy/2022/ (HTTP 200, or 301 for a case change)",
  },

  presentation (D5): {
    each project: "case study page (problem, stack, lessons, screenshots, GitHub link)",
    legacy apps: "original code, unchanged, inside the legacy site (D11); short link /legacy/<slug>/, linked as Try it",
    legacy list: [NasaApod1, PhotographyWall, FurnitureWorldEmailer, CocktailSearch, WowOwenWilson],
    NasaApod2: "rebuilt as a React island (B6, B7), case study compares it with 1.0",
    NasaApod1: "original 2022 app, unchanged, at /legacy/nasa-apod-v1/; it calls the same /api/apod",
    Mise: "card links to mise.nicledoux.dev",
    Homelab: "card links to github.com/NicLedoux/homelab (sanitized configs and docs); case study in Phase 3",
    CrudTodoList: {
      page: "case study only; no live app",
      repo: "github.com/NicLedoux/CRUD_ToDoTasks-Demo",
      stack: "Node, Express, EJS, Mongoose (MongoDB)",
      screenshot: "CRUD_screenshot.png (3840x1933, repo root; crop to the card at compile)",
      hosting: "none. Nic deleted the Fly.io app and account on 2026-12-11 (saved about $7/month)"
    }
  },

  // Wow calls a third-party API: owen-wilson-wow-api.onrender.com (HTTP 200 on 2026-12-11).
  // Nic does not own that API. If it stops, Wow stops. Accept the risk (archive project).
  dependencies: { WowOwenWilson: "owen-wilson-wow-api.onrender.com (external)" }
}
```

## 3c. Visual Design (D10, B3)

```blueprint
Layout PhotoPanel {
  desktop (>= 960 px): {
    left:  "fixed panel, 20rem (320 px) wide, a little wider than its text, full viewport height: one landscape photo; overlay >= 0.62 black behind text, lighter (0.25) where no text sits",
    left_content: [logo (links home), menu (serif: Work, About, Resume, Contact), email and social links (not on contact), photo credit],   // D26: a menu, no name or pitch
    right: "scrolling work column, light background, project cards with thumbnail, title, year, one line, stack"
  },
  mobile (< 960 px): "photo becomes a header (about 33vh) with the menu in one row; no hamburger button (D26); work column follows",
  type: {
    display: "Newsreader (serif): name and headings",
    body:    "Inter Tight: text and UI",
    meta:    "IBM Plex Mono: years, stacks, captions"
  },
  color: {
    work_bg: "#F7F6F3", card: "#FFFFFF", border: "#E5E2DB",
    text: "#1A1A18", muted: "#6E6B63", accent: "#2F5D50 (deep green, links and stack tags)"
  },
  motion: "subtle only: View Transitions between pages; none with prefers-reduced-motion",
  rules: [
    "no themed props (see feedback: professional over costume)",
    "text on the photo meets WCAG AA contrast (4.5:1) after the dark overlay",
    // Model: spec/calc/overlay_contrast.py. Worst case (white pixel): 0.35 -> 2.20:1 (fail); 0.565 is the minimum; 0.62 used.
    "overlay: 0.25 on the whole photo; each text block adds 0.5 behind itself, so text sits on 0.625"
  ]
}

Constraint PhotoResolution {
  // Model: spec/calc/photo_panel_resolution.py (run 2026-12-11)
  source: "largest old-site photos are 1480 x 868 px (landscape)",
  result: "panel crop uses about 556-617 x 868 px; upscale 2.07x at 1440x900 Retina, 3.32x at 2560x1440 Retina",
  verdict: "too soft on Retina screens",
  need: "original files with height >= 1800 px (>= 2880 px for large Retina displays)",
  delivery: "export AVIF/WebP at several widths (srcset); Astro <Picture> generates them at build"
}

Layout CaseStudy {
  // D12: project pages are product-first. No landscape photo.
  pages: [Mise, NasaApod2, FurnitureWorldEmailer, PhotographyWall, archive entries],
  width: "full width; the photo panel is not shown",
  order: [
    hero: "large screenshot, or the live app (NASA APOD 2.0 viewer runs in the page)",
    summary: "one line + role, year, stack, links (Live, Code, Try the 2022 version)",
    sections: [problem, approach, architecture diagram, what broke and how I fixed it, lessons],
    gallery: "more screenshots, light and mobile views"
  ],
  nav: "small top bar with name (links home) and Work / About / Contact"
}

Assets PanelPhotos {
  // The photo panel appears on the main pages: home, work, about, contact (D12, D29).
  // Originals received 2026-12-11, in the repo root. Move to src/assets/panels/ at compile.
  home:    { file: "Cholla.jpg",       size: "5000 x 3295", crop_focus: "center (sun)" },
  about:   { file: "MtHodSunrise.jpg", size: "4000 x 2666", crop_focus: "center (peak)" },
  contact: { file: "TetnonBarn.jpg",   size: "5000 x 3307", crop_focus: "left of center (barn under peaks)" },  // confirmed 2026-12-11
  work:    { file: "MtStHelens_Meteor.jpg", size: "3300 x 2550", crop_focus: "right of center (peak and meteor)" },  // D29
  spare:   ["MesaArch.jpg 6237 x 4158", "GreenRiver.jpg 5811 x 3874"],

  sharpness (spec/calc/photo_panel_resolution.py): "all six <= 1.13x upscale at 2560 x 1440 Retina -> sharp",
  metadata: "no capture date, no camera, no GPS; Copyright tag present (good)",
  color: "no ICC profile embedded -> browsers assume sRGB; build converts and tags output as sRGB",
  rename at compile: { "MtHodSunrise.jpg": "mt-hood-sunrise.jpg", "TetnonBarn.jpg": "teton-barn.jpg" },
  rights: "Nic took all photos (confirmed 2026-12-11)",
  excluded: "fulls/14.jpg (shows a recognizable person who is not Nic)"
}


Assets Screenshots {
  // Needed for case studies. Desktop 1440 x 900 at 2x, plus one mobile view (390 x 844 at 3x).
  Mise: "capture after deploy (live app)",
  NasaApod2: "capture after build",
  FurnitureWorldEmailer: "capture from OldSite (client branding allowed, D24)",
  PhotographyWall: "capture from OldSite",
  CrudTodoList: "CRUD_screenshot.png (have it)",
  archive: "capture from OldSite at compile"
}
```

## 3d. Legacy Site (D11)

```blueprint
Legacy Site2022 {
  source: "OldSite/ (HTML5 UP template, jQuery), 22 MB",
  path: "/legacy/2022/",
  copy: "one copy only; the legacy project apps (D5) are the folders inside it",
  excluded: [netlify.toml, netlify/, assets/portfolio/NASA_apod/netlify/, assets/portfolio/LevelGround/ (D16), .DS_Store, *.code-workspace],
  code changes: "none (D5: legacy stays unchanged)",

  // Checked 2026-12-11: no root-absolute href/src paths. Relative paths work in a subfolder.
  // APOD 1.0 calls "/api/apod" (root-absolute) -> the new Worker on the same domain serves it.

  short_links (_redirects, 301): {
    "/legacy/nasa-apod-v1/"     -> "/legacy/2022/assets/portfolio/NASA_apod/",
    "/legacy/wow/"              -> "/legacy/2022/assets/portfolio/wow/",
    "/legacy/cocktail-search/"  -> "/legacy/2022/assets/portfolio/CocktailSearchApp/",
    "/legacy/furniture-world/"  -> "/legacy/2022/assets/portfolio/FurnitureWorld/",
    "/legacy/photography/"      -> "/legacy/2022/assets/portfolio/Photography/",
    // Case fix: the old index links to "photography/", but the folder is "Photography/".
    // Netlify hid this with a 301. Cloudflare paths are case-sensitive, so add a redirect.
    "/legacy/2022/assets/portfolio/photography/*" -> "/legacy/2022/assets/portfolio/Photography/:splat"
  },

  search engines (_headers): "X-Robots-Tag: noindex on /legacy/*",
  // Reason: the old site must not rank above the new one.

  external dependencies: {
    Photography: "Unsplash API, client-side access key in js/main.js (public by design; demo keys are rate-limited)",
    Wow: "owen-wilson-wow-api.onrender.com",
    CocktailSearch: "thecocktaildb.com"
  }
}
```

## 3g. Tests: Design and Content (reviewed 2026-12-11)

```blueprint
Tests SiteDesign {
  1.  >= 960 px: photo panel stays fixed; work column scrolls.
  2.  < 960 px: photo header about 33vh; menu in one row; no sideways scroll at 320 px.
  3.  Project pages have no photo panel; hero screenshot or live app is above the fold at 1440 x 900.
  4.  Home lists 4 featured projects in order; archive lists 4 (NASA 1.0, Cocktail Search, Wow, CRUD To-Do).
  5.  Featured cards show thumbnail, title, year, one line, stack; Mise card says it may take a few seconds to wake up.
  6.  Panel photo: AVIF/WebP srcset; mobile LCP image <= 120 KB (spec/calc/lcp_budget.py).
  7.  Panel crops keep the subject in view (sun, peak, barn).
  8.  No output image has GPS or camera metadata.
  9.  Text over the photo: contrast >= 4.5:1, checked automatically on every page.
  10. One h1 per page; skip link; axe: no serious or critical issues.
  11. prefers-reduced-motion: no page transitions.
  12. Lighthouse mobile meets D17 on Home, About, Contact, Work, Mise case study, NASA APOD 2.0.
  13. Each page has a unique title, description, and share image.
  14. sitemap.xml lists new pages; /legacy/ is not in it.
  15. Resume PDF link works (assets/NicLedouxResume.pdf, carried over); contact email link is correct.
  16. /legacy/2022/ renders like the old site; all images and CSS load.
  17. Each "Try it" link opens the right old app.
  18. /legacy/2022/assets/portfolio/LevelGround/ returns 404 (D16).
  19. Keyboard only: every page can be used with Tab, Enter, Esc; focus ring always visible.
  20. 200% zoom: no content lost.
}
```

## 3h. Contact Form (D20, draft 2026-12-11)

Reason: the 2022 Contact section used Netlify Forms. Netlify Forms does not work on Cloudflare.
The new Contact page keeps the mailto link and adds a form.

Evidence (checked 2026-12-11):
- DNS for nicledoux.com and nicledoux.dev is on Cloudflare (`denver`, `nicole` name servers).
- Mail for `nicledoux.dev` goes to Proton Mail (MX `mail.protonmail.ch`, `mailsec.protonmail.ch`). The form sends to `info@nicledoux.dev` (D22).
- Mail for `contact@nicledoux.com` uses Namecheap email forwarding (MX `eforward1-5.registrar-servers.com`, SPF `include:spf.efwd.registrar-servers.com`).
- Constraint: Cloudflare Email Routing on a zone replaces its MX records. Do not turn on Email Routing for `nicledoux.dev`, or Proton stops getting mail.
- A Worker sends email with the `send_email` binding. On Workers Free, it sends only to verified destination addresses. Those sends are free and do not count toward a quota.
- V7 (resolved by D32): `nicledoux.dev` can be a sending domain without a change to its Proton MX records. Nic sent a message with the live form on 2026-12-29, and it works.
- Finding (2026-12-29): `nicledoux.dev` has two SPF records (Proton, and an old one from Namecheap). Two SPF records make SPF fail. Delete the Namecheap record.
- Turnstile tokens are valid for 300 s and are single-use (`timeout-or-duplicate` on reuse).

```blueprint
Page ContactForm {
  path: "/contact/",
  layout: PhotoPanel,
  fields: [
    name:    {type: text,  required, maxLength: 100, autocomplete: "name"},
    email:   {type: email, required, maxLength: 254, autocomplete: "email"},
    message: {type: textarea, required, minLength: 10, maxLength: 5000},
    leave_blank: {type: text, honeypot (browsers can fill in a field with the name "company"), hidden from people and screen readers, tabindex: -1}
  ],
  submit: "native HTML form POST to /api/contact (no fetch, no framework)",
  turnstile: {
    mode: "managed",
    load: "script loads when the form first gets focus. The form is in the first screen, so a viewport rule would load it for each visitor",
    reason: "keeps LCP and TBT on /contact/ at the D17 budget"
  },
  fallback: "the mailto link (info@nicledoux.dev) stays beside the form, or below it on a narrow screen. A noscript text sends visitors without JavaScript to it",
  results: [
    success -> 303 to /contact/sent/ ("Thanks, I got your message."),
    error   -> 303 to /contact/?error=<code>; the page shows the error in a live region and keeps focus on it
  ],
  accessibility: [
    "visible label on each field; the browser reports an empty or incorrect field on that field",
    "required fields marked in text, not only by color",
    "Turnstile widget has its own accessible fallback; the mailto link is the other path"
  ]
}

Service ContactApi {
  route: "POST /api/contact",
  bindings: {
    EMAIL: send_email { destination_address: "info@nicledoux.dev" },   // verified destination address (N5)
    TURNSTILE_SECRET: wrangler secret,
    CONTACT_LIMIT: rate limiting binding, key = client IP
  },
  steps: [
    1. reject if method != POST or Content-Type is not form-urlencoded         -> 405 / 415,
    2. reject if Origin is not the site origin                                  -> error=origin,
    3. reject if body > 80 KB (5,000 characters can be 60 KB)                                                   -> 413,
    4. if honeypot is not empty: return the success redirect, send nothing,
    5. validate fields (trim; lengths as in ContactForm; email syntax check)    -> error=fields,
    6. rate limit: CONTACT_LIMIT per IP                                         -> error=busy,
    7. POST siteverify {secret, response, remoteip}, 5 s timeout;
       require success = true and hostname = the site host                      -> error=check,
    8. env.EMAIL.send({
         to: destination_address,
         from: website@nicledoux.dev,   // D32; the binding allows only this sender
         replyTo: visitor email,
         subject: "Website contact from " + name (CR and LF removed, 80 chars max),
         text: plain text only (no html part)
       })                                                                        -> error=send,
    9. 303 to /contact/sent/
  ],
  privacy: [
    "the Worker stores no message",
    "logs keep the result code only; never name, email, or message text"
  ],
  security: [
    "plain text body only: no HTML injection into the email",
    "the visitor never sets To, From, or headers; only Reply-To, after validation",
    "header injection blocked: CR/LF removed from name; email must pass syntax check"
  ]
}

Change Csp {
  "/contact/ and /contact/sent/ add: script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com",
  "form-action 'self' stays"
}

Change JsBudget {
  "/contact/ is the one content page with JS: the Turnstile script plus <= 2 KB (gzip) of form code: late load, wait for the check, error text, and draft",
  "Lighthouse targets for /contact/ do not change (D17)"
}
```

Phase: build with the Phase 2 Worker (it adds the Worker script and bindings).

### 3h-tests. Contact Form Tests (draft)

Worker (Vitest with the Workers pool):
1. A valid post sends 1 email and returns 303 to `/contact/sent/`.
2. The email has Reply-To = the visitor, To = the fixed address, and a text body only.
3. A name with CR/LF gives a subject with no line breaks.
4. A filled honeypot returns the success redirect and sends no email.
5. Each field out of its length range returns `error=fields` and sends nothing.
6. A bad email address returns `error=fields`.
7. A missing or failed Turnstile token returns `error=check`.
8. A Turnstile hostname that is not the site returns `error=check`.
9. A foreign Origin returns `error=origin`.
10. A body over 80 KB returns 413.
11. GET returns 405.
12. Over the rate limit returns `error=busy` and sends nothing.
13. A send error returns `error=send`, and the page still shows the mailto link.
14. Logs never contain the name, email, or message.

Browser (Playwright, Turnstile test keys):
15. The form submits with the keyboard only and reaches `/contact/sent/`.
16. Each error code shows a message in a live region, and focus moves to it.
17. No Turnstile request happens before the form gets focus.
18. axe: no serious or critical issues on `/contact/` and `/contact/sent/`, with errors shown.
19. Lighthouse mobile on `/contact/` meets D17.

## 4. NASA APOD — Root Cause (Evidence, 2026-12-11)

- The page shell `/assets/portfolio/nasa_apod/` loads (HTTP 200). The data call fails.
- `GET https://nicledoux.com/api/apod` returns HTTP 502 after 15 to 28 s (3 of 3 tries).
- `GET https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY` returns HTTP 503 after 4 s: "upstream connect error ... connection timeout".
- `apod.js` does not check `response.ok`. It has no timeout, no retry, and no cache.
- `main.js` logs errors to the console only. The user sees an empty page.

Conclusion (updated 2026-12-11): NASA retired the legacy API. The api.nasa.gov page says APOD data now comes from `science.nasa.gov/wp-json/wp/v2/apod-basic`, and the legacy APOD API was archived on 2026-12-01. Developer reports say failures started around 2026-10-01. The old code also has no defense against an upstream failure.

```blueprint
Requirement ApodResilience {
  // Draft. Values need confirmation.
  the service shall cache each APOD entry by date in Workers KV after the first good fetch,
  the service shall return the cached entry when the upstream fails,
  the service shall stop an upstream call after a timeout budget,
  the UI shall show a clear message when no entry is available
}
```

### 4a. APOD Behavior (D6)

```blueprint
Scenario apod_request {
  Given a date (default: today, US Eastern time),

  if (date in KV)                    { return cached entry, no NASA call }
  else if (apod-basic answers within 8 s) { normalize, write to KV, return entry }
  else if (apod-basic returns 404)   { return 404 "no entry for this date" (archive gap) }
  else if (date == today)            { return most recent cached entry, flag "latest available" }
  else                               { return "unavailable" + offer a random cached entry }
}

Job apod_prefill {
  schedule: "once per day (Cron Trigger), after NASA posts the new entry",
  action: "fetch today's entry; write to KV; retry on the next run if NASA fails"
}

Constraint ApodCacheSize {
  // Model: spec/calc/apod_cache_size.py (run 2026-12-11)
  stores: "JSON only; images stay on apod.nasa.gov",
  worst case (all 11,502 dates, 2x measured text): "41 MB = 4.1% of the 1 GB KV limit",
  in 50 years, same worst case: "107 MB = 10.7%",
  writes: "pre-fill uses 1 of 1,000 free writes per day",
  eviction: "none needed"
}

ErrorPath kv_write_limit_reached {
  // A bot that requests many old dates could use all 1,000 writes in a day.
  the Worker shall return the NASA entry without a write,
  the Worker shall not fail the request
}
```

### 4b. NASA APOD 2.0 UI (D7, B7)

```blueprint
Island ApodViewer {          // React, client:visible
  features: [
    prev_next_day: "buttons + Left/Right arrow keys; next is disabled on today",
    deep_link: "?date=YYYY-MM-DD; invalid or out-of-range date -> today + notice",
    hd_view: "click image -> full screen hdurl; Esc closes",
    states: [loading, ok, latest_available, unavailable, video, legacy_media],
    surprise_me: "random cached entry (same path as the fallback)"
  },
  date_range: "1995-06-16 to today (US Eastern)",
  later: [month_grid]
}
```

```blueprint
Contract ApiApod {           // shared by 1.0 (legacy) and 2.0
  path: "GET /api/apod?date=YYYY-MM-DD",
  body: "NASA APOD JSON fields, unchanged names (title, date, explanation, url, hdurl, media_type, copyright)",
  meta: "header X-Apod-Source: cache | nasa | latest | random",
  // Reason: 1.0 reads the raw NASA fields. New fields go in headers, so 1.0 works without code changes.
  errors: {503: "unavailable; JSON body {error, retryAfterSeconds}"}
}
```

### 4c. New Upstream: apod-basic (D14)

Measured on 2026-12-11 (`curl`, 4 requests): HTTP 200 in 0.72 to 0.95 s. Legacy endpoint: HTTP 503 after 13 s.

```blueprint
Upstream ApodBasic {
  base: "https://science.nasa.gov/wp-json/wp/v2/apod-basic",
  auth: "none (no API key)",
  one_date: "GET /{YYMMDD}            e.g. /250704 -> 2025-07-04",
  latest:   "GET ?per_page=1",
  list:     "GET ?per_page=25&page=N  (server caps per_page at 25)",
  total:    "x-wp-total: 11494 entries (11,502 calendar days -> the archive has gaps)",
  fields: [date, post_id, title, permalink, media_type, explanation, credit, copyright, alt, url, hdurl, basic_html, basic_html_url],
  cache_control: "max-age=60"
}

// Differences from the legacy API (each one breaks APOD 1.0 today):
Differences {
  url:         "now the article page, not the image",
  hdurl:       "the image (often 2-3 MB; e.g. 2026-12-11 is 2.68 MB); for video, a poster frame",
  video_src:   "not in a field; only inside basic_html (<video>/<source>/<iframe> src)",
  explanation: "HTML, starts with '<strong>Explanation:</strong>', contains links",
  copyright:   "HTML (same as credit); never null; legacy used null for public domain",
  placeholder: "some old entries (e.g. 1995-06-16) have hdurl .../news-thumbnail.png and no media in basic_html",
  date_param:  "YYMMDD in the path; ISO dates return HTTP 400"
}

Adapter ApodNormalize {
  // The Worker maps apod-basic to the legacy field shape (Contract ApiApod).
  date:        "unchanged (YYYY-MM-DD)",
  title:       "unchanged",
  media_type:  "image | video | other",   // NASA also sends "iframe" (D27)
  url: {
    image: hdurl,
    video: "first <video>/<source> src (.mp4) or <iframe> src (YouTube/Vimeo) from basic_html",
    other: "permalink"
  },
  hdurl: { image: hdurl, video: "poster frame (hdurl)" },
  explanation:      "plain text: strip tags, decode entities, remove leading 'Explanation:'",
  explanation_html: "sanitized HTML for 2.0: allow a, b, strong, i, em; a gets rel=noopener and target=_blank",
  copyright:        "plain text from credit; strip 'Image Credit & Copyright:' prefix; empty -> null",
  permalink:        "added: link to the NASA article (credit and source)",
  placeholder rule: "hdurl contains 'news-thumbnail' and basic_html has no media -> media_type: other",
  stored in KV:     "normalized JSON only (basic_html is not stored)",

  // Result: APOD 1.0 main.js works with no code changes:
  //   image -> img.src = url (now the image) ; video .mp4 -> <video> ; iframe -> <iframe> ; other -> legacy message.
  //   It uses innerText, so explanation and copyright must be plain text.
}

Finding ImageSizes {
  // Checked 2026-12-11 on 3 entries (2026-12-11, 2025-07-04, 2010-06-15).
  api: "one image only: hdurl (full size). No srcset, no size fields; basic_html has no <img>.",
  original sizes: "2.0 MB, 2.7 MB, 6.0 MB",
  host: "assets.science.nasa.gov is Adobe AEM; it has renditions at <hdurl>/jcr:content/renditions/...",
  renditions (undocumented, all 3 entries had them): {
    "cq5dam.web.1280.1280.jpeg":     "336-686 KB JPEG, max 1280 px",
    "cq5dam.thumbnail.319.319.png":  "112-250 KB PNG",
    "cq5dam.thumbnail.140.100.png":  "28-39 KB PNG"
  },
  decision: [
    "resize source: the 1280 rendition when it exists (smaller fetch than a 6 MB original), else hdurl",
    "blurred placeholder: the 140x100 rendition",
    "the renditions are undocumented; on 404, use hdurl (test 26)"
  ]
}

Rule ApodImageLoading {
  // Both: a tiny image first, then the right size for the screen. The full original only on request.
  step 1 (instant): "140x100 rendition, blurred, in a box with the final width/height (no layout shift)",
  step 2 (screen size): "<img srcset> of resized widths 480 / 960 / 1600 (AVIF/WebP); the browser picks by layout width x DPR",
  sizes: "(min-width: 1100px) 1000px, 100vw",
  step 3 (on request): "full-size hdurl only in the HD view",
  hd prefetch: "none (D28)",
  not used: "loading the full original in the background for everyone (2-6 MB per date; hurts phones, data plans, and LCP)",
  fade: "cross-fade from placeholder to image in 200 ms; none with prefers-reduced-motion"
}

Rule BrowserCache {
  past_date:  "Cache-Control: public, max-age=31536000, immutable",
  today:      "Cache-Control: public, max-age=3600",
  latest/random fallback: "Cache-Control: no-store",
  errors:     "Cache-Control: no-store"
}

Rule ImageWeight {
  // hdurl images are large. 2.0 shows them with loading=lazy, width/height set, and a blurred thumbnail first.
  V4 (checked 2026-12-11): "Cloudflare Images Free plan: 5,000 unique transformations/month; over the limit, new ones return error 9422, no charge",
  // Superseded by D28: NASA's resizer is used.
  route: "GET /api/apod/image?date=YYYY-MM-DD&w=480|960|1600|og -> Worker fetch(hdurl, {cf: {image: {width, format: auto, quality: 80}}})",
  budget (spec/calc/apod_cache_size.py): "daily entries use 124/month; visitors can open about 1,219 other dates/month",
  over limit or error: "redirect to the 1280 rendition, else the original hdurl (slower, still works)"
}
```

### 4d. Tests: APOD Worker (reviewed 2026-12-11)

```blueprint
Tests ApodWorker {
  // Cache and upstream
  1. Cached date -> entry, X-Apod-Source: cache, no upstream call.
  2. Uncached date -> upstream call, KV write, X-Apod-Source: nasa; second request is a cache hit.
  3. Upstream slower than 8 s -> request stops; fallback path runs (no 15-28 s hang).
  4. Upstream 4xx/5xx -> no KV write.
  // Fallbacks
  5. Today fails, today not cached -> most recent cached entry, X-Apod-Source: latest.
  6. Past date fails, not cached -> 503 {error, retryAfterSeconds}.
  7. ?random=1 -> random cached entry, X-Apod-Source: random.
  8. Empty KV + upstream down -> clear 503, no crash.
  // Input
  9.  date=1995-06-15 -> 400.
  10. Future date -> 400.
  11. date=2026-13-40 or abc -> 400.
  12. At 23:00 US Eastern, "today" is the Eastern date, not the UTC date.
  // Limits and safety
  13. KV write limit reached -> visitor still gets the entry.
  14. No secret value appears in any response.
  15. Response fields match the legacy shape; 1.0 main.js renders it unchanged.
  // Daily job
  16. Cron run writes today's entry; on upstream failure, the next run retries.
  // Upstream migration (D14)
  17. Image entry -> url is the image file, not the article page.
  18. .mp4 video entry (2026-12-09) -> url is the .mp4; 1.0 plays it in <video>.
  19. YouTube video entry -> url is the embed URL; 1.0 shows it in an iframe.
  20. explanation has no HTML tags and no leading "Explanation:".
  21. explanation_html keeps links; removes scripts and event handlers.
  22. Placeholder entry (1995-06-16) -> media_type: other; 1.0 shows the legacy-media message.
  23. Archive gap date -> 404 "no entry for this date".
  24. Cache-Control: past date max-age=31536000 immutable; today max-age=3600; fallback no-store.
  25. /legacy/nasa-apod-v1/ shows today's entry.
  26. If an AEM rendition returns 404, the resize route uses hdurl and still returns an image.
}
```

### 4e. APOD 2.0 UI and Share Metadata (reviewed 2026-12-11, D15)

```blueprint
Worker ApodShareMeta {
  route: "/projects/nasa-apod*",     // only this page runs the Worker; other pages stay static
  on request(date) {
    entry = KV.get(date) or upstream (same rules as /api/apod, 3 s budget)
    HTMLRewriter <head> {
      <title>:        "{title} · NASA Picture of the Day · Nic Ledoux",
      description:    "first 160 chars of explanation (plain text)",
      og:title, og:description, og:url (canonical, with ?date=),
      og:image:       "image -> /api/apod/image?w=og (1200x630) ; video -> poster ; other -> default site image",
      twitter:card:   "summary_large_image"
    }
    if (no entry or error) { serve the page with default tags, HTTP 200 }
  },
  limit risk: "over 100,000 Worker requests/day -> this page only returns 429 (accepted)",
}

Island ApodViewer {
  title: "document.title = same format on each date change (no Helmet)",
  rapid navigation: "AbortController cancels older requests; only the last date renders"
}

Tests ApodUI {
  1.  Prev button and Left key go back one day; Next and Right go forward.
  2.  Next is inactive on today; Prev is inactive on 1995-06-16.
  3.  Date picker + Enter loads the date; arrow keys do not change the date while the picker has focus.
  4.  Navigation updates ?date= with history.pushState; browser Back returns to the previous date.
  5.  ?date=2025-07-04 loads that date first.
  6.  ?date=abc or a future date -> today + short notice.
  7.  Image click opens HD view; Esc / close / outside click closes; focus returns to the image.
  8.  HD view is offered for images only.
  9.  Loading state keeps the layout size (no layout shift).
  10. Latest-available banner names the date shown.
  11. Unavailable message + "Show a random saved picture" button.
  12. Archive-gap date has its own message; Prev/Next still work.
  13. .mp4 plays in a native player; YouTube shows as an embed.
  14. Legacy media shows the explanation + NASA article link.
  15. Surprise me loads a random cached entry and updates ?date=.
  16. Explanation links open in a new tab; credit and "View on NASA" show on every entry.
  17. All controls work by keyboard and show a focus outline.
  18. alt = NASA alt text, or the title when alt is the generic "See Explanation..." text.
  19. prefers-reduced-motion -> no transitions.
  20. Lighthouse mobile: performance >= 90, accessibility >= 90.
}

Tests ApodShareMeta {
  1. No-JS fetch of ?date=2025-07-04 -> <title> and og:title contain "NGC 6946 and NGC 6939"; og:image is that image.
  2. No date -> today's title and image.
  3. Video date -> og:image is the poster.
  4. Bad date, archive gap, or upstream down -> default tags, HTTP 200.
  5. og:description is plain text, <= 160 chars.
  6. After Prev in the browser, document.title matches the new date.
  7. A link preview checker shows the right title and image.
}
```

## 4f. Accessibility and Performance Standard (D17)

```blueprint
Standard Accessibility {
  target: "WCAG 2.2 Level AA on every new page",
  rules: [
    "semantic HTML first: header, nav, main, article, footer; one h1 per page; no skipped heading levels",
    "skip link to main content as the first focusable element",
    "every interactive element is a native button or link, reachable by Tab, with a visible focus ring (>= 3:1 contrast)",
    "target size >= 24 x 24 CSS px (WCAG 2.5.8)",
    "text contrast >= 4.5:1 (>= 3:1 for large text); text over photos checked after the overlay",
    "images: meaningful alt; decorative images alt=\"\"",
    "dynamic states (loading, latest, unavailable) announced with aria-live=polite",
    "HD view dialog: <dialog>, focus moves in, Esc closes, focus returns",
    "prefers-reduced-motion: no transitions; prefers-color-scheme is not required (light design)",
    "zoom to 200% and 320 px width: no loss of content, no sideways scroll",
    "lang=en on <html>; page titles unique",
    "videos: native controls; no autoplay with sound"
  ],
  legacy site: "out of scope (kept unchanged, D11)"
}

Standard Performance {
  lighthouse targets (mobile, every new page): { performance: 100 goal / 95 floor, accessibility: 100, best_practices: 100, seo: 100 },
  web vitals budgets (Lighthouse mobile, Slow 4G): { LCP: "<= 1800 ms", CLS: "<= 0.02", TBT: "<= 100 ms" },
  field target: "INP <= 200 ms",

  // Model: spec/calc/lcp_budget.py (run 2026-12-11)
  // Same-origin LCP image: 120 KB -> 1434 ms; 195 KB is the maximum for 1800 ms.
  // NASA hdurl as-is (2,680 KB, other origin) -> about 14,400 ms. Resizing (V4) is required.
  budgets: {
    LCP image (mobile panel or APOD image): "<= 120 KB",
    JavaScript per page: "0 KB on content pages; <= 75 KB gzip on the APOD page (D28)",
    CSS: "<= 20 KB gzip, critical CSS inlined",
    fonts: "<= 90 KB woff2 total; self-hosted, latin subset, font-display: swap; preload the body font only",
    HTML: "<= 30 KB gzip"
  },
  techniques: [
    "static pages from Astro; islands with client:visible",
    "panel photo: <link rel=preload as=image imagesrcset> + fetchpriority=high; never lazy",
    "other images: loading=lazy, decoding=async, width/height set (no layout shift)",
    "AVIF first, WebP fallback (Astro <Picture>)",
    "APOD image through the resize route (V4), with a small blurred placeholder",
    "no third-party scripts (no analytics script; use Cloudflare Web Analytics only if wanted)",
    "immutable cache for hashed assets: Cache-Control: public, max-age=31536000, immutable"
  ]
}

Pipeline LighthouseCI {
  // Added to PortfolioCI test job.
  runs: "@lhci/cli on the built site: Home, About, Contact, Work, Mise case study, NASA APOD 2.0 (3 runs each, median)",
  assert: "fail the PR if any score or budget above is missed",
  axe: "@axe-core/playwright on the same pages: fail on serious or critical issues"
}
```

## 5. Decisions Log

| ID | Question | Answer | Date |
|----|----------|--------|------|
| D1 | Mise: separate live app, or part of the portfolio codebase? | Separate app at `mise.nicledoux.dev`. It stays in its own repo `NicLedoux/mise`, with its own pipeline. The portfolio links to it. | 2026-12-11 |
| D2 | Portfolio frontend framework? | Astro, with React islands for interactive parts. Mise stays full MERN. | 2026-12-11 |
| D3 | Hosting? | Split. Portfolio and `/api/apod` on Cloudflare Workers. Mise on Google Cloud Run. Netlify retires after cutover. | 2026-12-11 |
| D4 | Which projects to show? | Featured: Mise, NASA APOD, Furniture World Emailer, Landscape Photography Wall. Archive: Cocktail Search, Wow, CRUD To-Do, Level Ground. | 2026-12-11 |
| D5 | How to show old projects? | Case study page plus the original app, unchanged, at `/legacy/<slug>/`. Exceptions: NASA APOD is rebuilt. Mise links to `mise.nicledoux.dev`. CRUD To-Do gets a case study only. | 2026-12-11 |
| D6 | APOD fallback when NASA fails? | B + C: message plus a random cached entry, and a daily pre-fill job. Cache size checked by model: no limit risk. | 2026-12-11 |
| D7 | APOD versions and UI? | 2.0 is featured, with prev/next, deep link, HD view, clear states, Surprise me. 1.0 stays as a legacy entry. Month grid later. | 2026-12-11 |
| D8 | Branch for APOD 2.0? | `feature/apod-v2`, created from `react-rebuild` when coding starts. It merges back to `react-rebuild` after its tests pass. | 2026-12-11 |
| D9 | Route for `mise.nicledoux.dev`? | Cloudflare Worker proxy to Cloud Run (`*.run.app`), with path routing: `/api` and `/socket.io` to the backend, other paths to the SSR frontend. | 2026-12-11 |
| D10 | Design direction? | Photo panel: a fixed landscape photo on the left, a light scrolling work column on the right. Themed directions rejected as unprofessional. | 2026-12-11 |
| D11 | Keep the old site? | Yes. Whole old site at `/legacy/2022/`, unchanged, not indexed by search engines. Short links redirect to the apps inside it. | 2026-12-11 |
| D12 | What leads a project page? | Screenshots or the live app. The photo panel shows only on home, about, and contact. | 2026-12-11 |
| D13 | Panel photos? | Home: Cholla. About: Mt Hood sunrise. Contact: Teton barn. Spares: Mesa Arch, Green River, Mt St Helens meteor (kept off the repo, in `NicLedoux.com/src/assets/photos/`, until a page uses one). | 2026-12-11 |
| D14 | NASA changed the API. What now? | Use `science.nasa.gov/wp-json/wp/v2/apod-basic` (no key). The Worker normalizes it to the legacy shape, so 1.0 works unchanged. Add browser cache rules. | 2026-12-11 |
| D15 | Page title and share previews for APOD 2.0? | The Worker adds per-date title and Open Graph tags with HTMLRewriter. The island sets document.title. No Helmet. | 2026-12-11 |
| D16 | Level Ground? | Remove it everywhere, also from the legacy copy. It was a theme, not Nic's own work. | 2026-12-11 |
| D17 | Accessibility and speed? | WCAG 2.2 AA; Lighthouse mobile 100 goal (95 floor for performance), 100 for the other three; budgets enforced in CI. | 2026-12-11 |
| D18 | Compile? | Defaults Q1 and Q2 accepted. Compile in 5 phases; Phase 1 started 2026-12-11. | 2026-12-11 |
| D20 | Contact form? | Add one. Native form POST to a Worker route. Turnstile checks for bots. The Worker sends a plain text email to Nic with Reply-To set to the visitor. Nothing is stored. The mailto link stays. Built in Phase 2. | 2026-12-11 |
| D21 | Domain and repo? | New repo `NicLedoux/nicledoux.dev`. The new site lives at `nicledoux.dev`; Mise at `mise.nicledoux.dev`. During the build, the new site deploys to `nicledoux.dev` (no workers.dev URL). `nicledoux.com` stays on Netlify until cutover. At cutover, every `nicledoux.com` URL returns 301 to the same path on `nicledoux.dev`, and the 2022 site lives at `nicledoux.dev/legacy/2022/`. No pop-up and no second live site. Supersedes D0 and D19. | 2026-12-11 |
| D22 | Contact email? | `info@nicledoux.dev` (Proton Mail). The form sends there, and the mailto link uses it. | 2026-12-11 |
| D23 | Keep `contact@nicledoux.com`? | Yes. Its forwarding moves from Namecheap to Cloudflare Email Routing on the `nicledoux.com` zone and forwards to `info@nicledoux.dev`. | 2026-12-11 |
| D24 | Show Furniture World client branding? | Yes. The 2022 emailer is published at `/legacy/furniture-world/` and the case study may show the client's name and logos. Resolves Q1. | 2026-12-11 |
| D25 | Show the homelab? | Yes. Featured, second after Mise. It shows infrastructure and security work that no other project shows. | 2026-12-29 |
| D26 | What is the photo panel for? | It is the menu. The name and pitch show one time, in the home column. The email is with the social links. The panel is 20rem wide, not 40%. | 2026-12-29 |
| D27 | APOD Worker details found during the build? | `iframe` entries become `video` only for YouTube and Vimeo, else `other`. Before NASA posts today's entry, the Worker returns the newest one (`latest`). A date one day ahead returns today, for visitors east of New York. The cron job runs each hour from 04:15 to 17:15 UTC and stops after a success. A Worker rate limit (120 per minute per IP) protects `/api/apod`; the zone rule is still for Mise. Error bodies have `title` and `explanation`, so 1.0 shows them. Largest entry measured: 5.5 KB, so the full archive is at most 64 MB (6.4% of the KV limit). The image resize route was dropped (D28). | 2026-12-29 |
| D28 | How does the 2.0 viewer get and show pictures? | NASA's own resizer (`/dynamicimage/assets/...?w=`) replaces the Cloudflare Images route `/api/apod/image`. It answered 45 of 45 sampled pictures at 4 sizes, in 0.2 s median. If it fails, the viewer uses the original. The page is `/projects/nasa-apod/`. The Worker puts the entry, the picture, and the share tags in the HTML; React starts with `createRoot`, not an Astro island, because the CSP does not allow inline scripts. JavaScript budget for this page: 75 KB gzip (React DOM is 67 KB). LCP limit for this page: 2,200 ms (measured 2,020 ms; the picture is on another host). Surprise me picks a date from 2003 on, because NASA lost many older pictures; saved entries are the fallback. Full size loads only on click, not on hover. | 2026-12-29 |
| D29 | Which pages have the photo menu? | Home, work, about, and contact, so the menu does not move between them. Project pages and the 404 page keep the top bar: their own pictures need the width. Changes D12. | 2026-12-29 |
| D30 | How do cards show the pictures? | Featured cards show a 16:10 picture, on top in a narrow column and at the side in a wide one. Archive cards keep the 88 px picture. At 88 px a screenshot is not readable. Mise uses a local copy with sample recipes until Phase 4. The homelab uses a diagram made from the one in its repo. | 2026-12-29 |
| D31 | How does the main column use a wide screen? | Maximum width 80rem instead of 52rem. Existing content is larger; no new content. The first featured project is a full-width card. Other cards are in two columns, so four cards fill two rows. Paragraphs stop at 68 characters. The home page shows Nic's portrait from the 2022 site beside the introduction. | 2026-12-29 |
| D32 | Which address sends the contact form email? | `website@nicledoux.dev`, with `nicledoux.dev` as a Cloudflare Email Sending domain. No MX change is needed (V7). The draft of a message stays in the visitor's browser until it is sent. | 2026-12-29 |
| D33 | How does a visitor go home? | The NL logo links home on every page. The menu has no Home link, because it was the same link twice. |
| D34 | What do the cards link to? | A Demo link and a Code link, each only when it exists. The first link covers the card. The title is not a link, so no address is there twice. |
| D35 | Where is the Photography Wall? | In its own repo, at `photos.nicledoux.dev`. A Worker holds the Unsplash key. The 2022 copy is removed, and its links redirect. |
| D36 | What happens to nicledoux.com? | It is retired. Cloudflare redirects the home page to `nicledoux.dev`, and every other address to the same path in `/legacy/2022/`. The domain and its email records stay. |
| D37 | How does a wide photo fit the tall panel? | The work page photo is zoomed out on desktop, so the full mountain and the meteor show. The panel above it has the color of the photo's sky. |
| D19 | Branches and cutover? (superseded by D21) | `main` stays the old Netlify site until Phase 5. Phase branches merge into `react-rebuild`. CI deploys `react-rebuild` to a workers.dev test URL. Cutover: stop Netlify auto-publish first, attach the domain to the Worker, merge to `main`, move the deploy trigger to `main`, keep Netlify 1 week as a fallback. | 2026-12-11 |
| D0 | Which branch holds the v2 work? (superseded by D21) | `react-rebuild` in `NicLedoux/NicLedoux.com` | 2026-12-11 |

## 6. Compile Gate

Open questions (defaults proposed; Nic to accept or change):
- Q1 (resolved by D24): Furniture World client branding may be shown.
- Q2 (accepted 2026-12-11): no bar on the legacy site; keep it exactly as it was (D5, D11).

- Q3 (resolved by D22): the form sends to `info@nicledoux.dev`.
- Q4 (resolved by D23): `contact@nicledoux.com` after cutover: keep it. Move its forwarding from Namecheap to Cloudflare Email Routing on the `nicledoux.com` zone and forward it to `info@nicledoux.dev`. This also gives the Worker a sender domain if V7 needs one.

Verify during setup (not blocking design):
- V5 Free-plan values for the one rate limiting rule.
- V6 The Worker rate limiting binding: allowed periods and limits on Workers Free (used by `CONTACT_LIMIT`).
- V7 Sender domain: can `nicledoux.dev` be an Email Service sending domain without a change to its Proton MX records? If not, send from `website@nicledoux.com` (Email Routing on the .com zone). Then send a test message and confirm Proton puts it in the inbox (SPF and DKIM pass).

Assumptions the design depends on:
- A1 `apod-basic` keeps its current fields and YYMMDD paths (checked 2026-12-11).
- A2 NASA AEM renditions stay available; the design falls back to hdurl if not.
- A3 Cloudflare Free limits as checked 2026-12-11 (100,000 Worker requests/day, KV 1 GB and 1,000 writes/day, 5,000 image transforms/month).
- A4 MongoDB Atlas M0 and Cloud Run scale-to-zero cost about $0 at demo traffic. The $5 budget alert detects a wrong assumption.
- A5 Mise's Jest setup starts its own in-memory MongoDB (confirm at compile).

Actions for Nic before or during compile:
- N1 Push the Mise commit b58f9ae (removes backend/.env from the public repo).
- N2 Accounts with 2FA: Cloudflare, Google Cloud, MongoDB Atlas.
- N3 Updated resume PDF, if wanted (else the old one carries over).
- N4 Create the empty GitHub repo `NicLedoux/nicledoux.dev` and apply §3e-repo.
- N5 Make sure `info@nicledoux.dev` exists in Proton (address or alias). Then verify it as a Cloudflare destination address (Cloudflare emails a link).

## 7a. Security and Operations (review 6)

```blueprint
Security Headers {
  // Set in _headers (portfolio) and by MiseProxy (Mise). Checked in CI.
  all pages: {
    Strict-Transport-Security: "max-age=31536000; includeSubDomains",
    X-Content-Type-Options: "nosniff",
    Referrer-Policy: "strict-origin-when-cross-origin",
    Permissions-Policy: "camera=(), microphone=(), geolocation=()",
    frame-ancestors: "'none'"
  },
  CSP new pages: {
    default-src: "'self'",
    script-src: "'self' (Astro inline scripts by hash; no 'unsafe-inline', no 'unsafe-eval')",
    style-src: "'self'",
    img-src: "'self' data: https://assets.science.nasa.gov",     // fallback images only
    media-src: "https://assets.science.nasa.gov",                 // APOD .mp4
    frame-src: "https://www.youtube-nocookie.com https://player.vimeo.com",
    connect-src: "'self'",
    object-src: "'none'", base-uri: "'self'", form-action: "'self'"
  },
  CSP /legacy/*: "looser (old jQuery and external APIs); separate rule; still frame-ancestors 'none'"
}

Security ApodWorker {
  input: "date must match ^\\d{4}-\\d{2}-\\d{2}$ and be a real date in range; w must be one of 480|960|1600|og",
  no_ssrf: "the image route never takes a URL from the request; it reads hdurl from the stored entry",
  host allowlist: "fetch and redirect only to assets.science.nasa.gov and science.nasa.gov",
  video allowlist: "iframe url only if host is youtube.com, youtube-nocookie.com (rewrite to nocookie), or player.vimeo.com; else media_type: other",
  html: "explanation_html sanitized by allowlist (a, b, strong, i, em); href only https:; React renders it in one place only",
  errors: "never return upstream error bodies or stack traces"
}

Security RateLimit {
  // Cloudflare Free plan: 1 rate limiting rule per zone (nicledoux.dev covers mise.nicledoux.dev; contact form uses the Worker binding, §3h).
  rule: "(path starts with /api/apod) OR (host = mise.nicledoux.dev AND path = /api/v1/user/login AND method = POST)",
  action: "block per IP when over the limit",
  reason: "protects KV writes (1,000/day), image transforms (5,000/month), and Mise login from brute force",
  V5 (verify at setup): "the Free plan's allowed period and timeout values for this rule"
}

Security Mise {
  // Found in the code on 2026-12-11.
  ok: [
    "passwords hashed with bcrypt (cost 10)",
    "JWT HS256, 24 h expiry, algorithm pinned in express-jwt",
    "login error does not say whether the username exists",
    "no dangerouslySetInnerHTML; React escapes user text"
  ],
  fix: [
    "M1: mongoose.set('sanitizeFilter', true) and type checks on req.body (stops {\"$ne\": null} style query injection)",
    "M2: server.js uses template.replace('<!--ssr-outlet-->', appHtml); a '$' pattern in user content (e.g. \"$'\") changes the output. Use a replacer function.",
    "M3: CORS and Socket.IO origin limited to https://mise.nicledoux.dev (§3b)",
    "M4: input limits: username 3-30 chars, password >= 12 chars, recipe fields max lengths, body size limit 100 KB",
    "M5: bcrypt cost 12",
    "M6: new JWT_SECRET (32+ random bytes) in Secret Manager; the committed one is never used",
    "M7: demo data: a seeded demo account and a note that recipes are public",
    "M8: before launch, replace recipe photos from other websites with photos that Nic owns or free-license photos; delete the three test copies of Kenji's Chili Paste Cubes; show a name for recipes whose author account is missing",
  ]
}

Security Accounts {
  two_factor: "on for GitHub, Cloudflare, Google Cloud, MongoDB Atlas, NASA (none needed now)",
  github: "secret scanning + push protection on both repos; Dependabot alerts + weekly version PRs; branch protection on main (PR + green checks)",
  cloudflare token: "API token scoped to Workers Scripts:Edit + Workers KV:Edit on this account; no Global API Key",
  gcp: "Workload Identity Federation limited to repo NicLedoux/mise, branch main; deploy SA least privilege",
  atlas: "M0 cluster; database user with readWrite on the mise db only; network access 0.0.0.0/0 (Cloud Run has no fixed egress IP) with a 32+ char password"
}

Operations {
  monitoring: [
    "Cloudflare Workers logs and analytics (errors, 4xx/5xx rate)",
    "uptime check every 5 min on https://nicledoux.dev and https://mise.nicledoux.dev/api/v1/recipes (Google Cloud Monitoring uptime check, email alert)",
    "APOD pre-fill job: alert if today's entry is missing at 12:00 US Eastern"
  ],
  cost guard: "Google Cloud budget alert at $5/month (email at 50%, 90%, 100%)",
  backups: "weekly GitHub Action: mongodump of the mise db to a private artifact, keep 4 (M0 has no backups)",
  privacy: "no cookies and no analytics script on the portfolio -> no cookie banner needed",
  incident: "rollback: wrangler rollback (portfolio, proxy) and Cloud Run previous revision (Mise)"
}

Tests Security {
  1.  securityheaders.com grade A on nicledoux.dev and mise.nicledoux.dev.
  2.  New pages load with no CSP violations in the console.
  3.  /api/apod?date=../../etc or a 2,000-char date -> 400.
  4.  /api/apod/image?url=https://evil.example -> ignored; only w and date are read.
  5.  An entry whose video iframe host is not on the allowlist -> media_type: other.
  6.  explanation_html with <script>, onerror=, or javascript: href -> removed.
  7.  Over the rate limit on /api/apod -> blocked; normal browsing is not blocked.
  8.  Mise login with {"username": {"$ne": null}} -> 400, no query runs with an operator.
  9.  A recipe titled "$' </script><script>alert(1)</script>" renders as text in SSR and after hydration.
  10. Signup with a 5-char password -> 400.
  11. Body larger than 100 KB -> 413.
  12. A push with a fake API key is blocked by GitHub push protection.
  13. The GCP budget alert exists; the uptime checks exist and alert by email.
  14. The weekly backup job produces a restorable dump (restore test once).
}
```

## 7. Security Findings (action needed now, outside the spec)

- S1: The public repo `NicLedoux/mise` tracks `backend/.env` (commits 43c9712 and 69106d7). Contents: `PORT`, a local `DATABASE_URL` (`mongodb://localhost:27017/mise`, no user, no password), and a 28-character `JWT_SECRET`. Risk: low, because Mise is not deployed. Action: stop tracking the file (done locally in b58f9ae, 2026-12-11; push still pending on 2026-12-11). Never use this `JWT_SECRET` in production. Generate a new secret for `mise.nicledoux.dev` and keep it in Google Secret Manager. History rewrite is optional.
- S2: The CS618 `cd.yaml` uses a long-lived service account JSON key. The new pipeline should use Workload Identity Federation.
