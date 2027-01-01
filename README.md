# nicledoux.dev

My portfolio site. See it at **[nicledoux.dev](https://nicledoux.dev)**.

## What's on it

- **[NASA Picture of the Day](https://nicledoux.dev/projects/nasa-apod/)**: my 2022 app stopped working when NASA retired its API, so I rebuilt it. It saves the pictures it has already loaded, so it still has something to show when NASA is down. The code is in [`src/worker`](src/worker).
- **[Mise](https://github.com/NicLedoux/mise)**: a recipe sharing app.
- **[Photography Wall](https://photos.nicledoux.dev)**: random landscape photos from Unsplash ([code](https://github.com/NicLedoux/photography-wall)).
- **[Homelab](https://github.com/NicLedoux/homelab)**: the home network and apps I run.
- **[My 2022 portfolio](https://nicledoux.dev/legacy/2022/)**: the old site, kept as an archive.

The rest is on the [work page](https://nicledoux.dev/work/).

## How it's built

- **[Astro](https://astro.build) and TypeScript**, with React only for the NASA viewer. The other pages are plain HTML, so they load fast.
- **Cloudflare Workers** serve the site, the NASA API, and the contact form.
- **GitHub Actions** tests every change in a real browser, and checks accessibility and Lighthouse scores. If a check fails, the change doesn't go live.

The design decisions, and the reasons for them, are in [`spec/`](spec/portfolio.blueprint.md).

## Contact

Use the [contact page](https://nicledoux.dev/contact/).
