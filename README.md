# nicledoux.dev

Portfolio site of Nic Ledoux. Built with Astro and React islands, served by Cloudflare Workers.

## Commands

| Command            | Action                                                                     |
| ------------------ | -------------------------------------------------------------------------- |
| `npm run dev`      | Start the dev server                                                       |
| `npm run build`    | Build the site to `dist/` (also copies the 2022 site into `/legacy/2022/`) |
| `npm run preview`  | Serve `dist/` with Wrangler, with production headers and redirects         |
| `npm test`         | Build-output tests (run after a build)                                     |
| `npm run test:e2e` | Browser and accessibility tests                                            |
| `npm run lhci`     | Lighthouse CI (mobile)                                                     |

## Workflow

Work on a branch and open a pull request. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
When the checks pass, merge with `gh pr merge --squash --auto`. A merge to `main` deploys to https://nicledoux.dev.

## Layout

- `src/` new site
- `OldSite/` the 2022 site, served unchanged at `/legacy/2022/`
- `spec/` design specification, decisions, and the calculation scripts behind its numbers
