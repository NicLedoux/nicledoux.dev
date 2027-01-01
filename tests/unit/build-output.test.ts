// Checks on the built site in dist/ (run after `npm run build`).
// Spec: §3d (legacy), §3e PortfolioCI tests 5-7, §3g SiteDesign tests 4, 8, 10, 13-15, 18.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';

const DIST = path.resolve('dist');
const CONTENT_PAGES = ['index.html', 'about/index.html', 'contact/index.html', 'work/index.html', '404.html'];
const SENT_PAGE = 'contact/sent/index.html';
const APOD_PAGE = 'projects/nasa-apod/index.html';
const NEW_PAGES = [...CONTENT_PAGES, SENT_PAGE, APOD_PAGE];

function read(rel: string): string {
  return readFileSync(path.join(DIST, rel), 'utf8');
}

function resolveTarget(urlPath: string): string | null {
  const clean = decodeURI(urlPath.split('#')[0].split('?')[0]);
  const p = path.join(DIST, clean);
  if (existsSync(p) && statSync(p).isFile()) return p;
  if (existsSync(path.join(p, 'index.html'))) return path.join(p, 'index.html');
  if (existsSync(p + '.html')) return p + '.html';
  return null;
}

function parseRedirects(): { from: string; to: string; status: string }[] {
  return read('_redirects')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const [from, to, status] = l.split(/\s+/);
      return { from, to, status };
    });
}

describe('build output', () => {
  it('builds every new page', () => {
    for (const page of NEW_PAGES) expect(existsSync(path.join(DIST, page)), page).toBe(true);
  });

  it('each new page has exactly one h1, a skip link, lang=en, a title, and a description', () => {
    for (const page of NEW_PAGES) {
      const html = read(page);
      expect(html.match(/<h1[\s>]/g)?.length, `${page} h1 count`).toBe(1);
      expect(html, page).toContain('href="#main"');
      expect(html, page).toContain('<html lang="en"');
      expect(html, page).toMatch(/<title>[^<]+<\/title>/);
      expect(html, page).toMatch(/<meta name="description" content="[^"]+"/);
      expect(html, page).toMatch(/<meta property="og:image" content="https:\/\/nicledoux\.dev\/[^"]+"/);
    }
  });

  it('cards show a demo link, a code link, or both (D34)', () => {
    const cards = read('work/index.html').match(/<article class="card[\s\S]*?<\/article>/g) ?? [];
    const labels = (title: string) => {
      const card = cards.find((c) => c.includes(`: ${title}</span>`)) ?? '';
      return [...card.matchAll(/<a [^>]*>\s*(\w+)/g)].map((m) => m[1]).join(' ');
    };
    for (const card of cards) expect(card).toMatch(/<a /);
    expect(labels('NASA Picture of the Day 2.0')).toBe('Demo Code');
    expect(labels('Homelab')).toBe('Code');
    expect(labels('Furniture World Emailer')).toBe('Demo');
  });

  it('every project card has a picture with alt text (D30)', () => {
    for (const page of ['index.html', 'work/index.html']) {
      const cards = read(page).match(/<article class="card[\s\S]*?<\/article>/g) ?? [];
      expect(cards, page).toHaveLength(10);
      for (const card of cards) expect(card, page).toMatch(/<img [^>]*alt="[^"]{10,}"/);
    }
  });

  it('page titles are unique', () => {
    const titles = NEW_PAGES.map((p) => read(p).match(/<title>([^<]+)<\/title>/)?.[1]);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('new pages ship no JavaScript (D17 budget: 0 KB on content pages)', () => {
    for (const page of CONTENT_PAGES.filter((p) => !p.startsWith('contact/')))
      expect(read(page), page).not.toMatch(/<script/);
  });

  it('small stylesheets are in the page, so the first paint does not wait', () => {
    for (const page of [...CONTENT_PAGES, SENT_PAGE]) expect(read(page), page).not.toMatch(/<link rel="stylesheet"/);
  });

  it('the contact form has a live spam check key, not a test key (§3h)', () => {
    expect(read('contact/index.html')).toMatch(/data-sitekey="0x[\w-]{20,}"/);
  });

  it('the contact pages load one script file of 2 KB gzip or less, and no inline code (§3h)', () => {
    for (const page of ['contact/index.html', SENT_PAGE]) {
      const scripts = [...read(page).matchAll(/<script([^>]*)>([^<]*)/g)];
      expect(scripts, page).toHaveLength(1);
      expect(scripts[0][2], page).toBe('');
      const src = scripts[0][1].match(/src="\/([^"]+)"/)![1];
      expect(read(src), page).not.toMatch(/\bimport\b/);
      expect(gzipSync(read(src)).length, page).toBeLessThanOrEqual(2048);
    }
  });

  it('the APOD page loads one script file of 75 KB gzip or less, and no inline code (D28)', () => {
    const scripts = [...read(APOD_PAGE).matchAll(/<script([^>]*)>([^<]*)/g)];
    const code = scripts.filter((s) => !s[1].includes('application/json'));
    expect(code).toHaveLength(1);
    expect(code[0][2]).toBe('');
    const seen = new Set<string>();
    const add = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const m of read(`_astro/${file}`).matchAll(/["']\.\/([\w.-]+\.js)["']/g)) add(m[1]);
    };
    add(code[0][1].match(/src="\/_astro\/([^"]+)"/)![1]);
    const bytes = [...seen].reduce((sum, f) => sum + gzipSync(read(`_astro/${f}`)).length, 0);
    expect(bytes).toBeLessThanOrEqual(75 * 1024);
  });

  it('every internal link on new pages resolves (directly or by a redirect)', () => {
    const redirects = parseRedirects();
    for (const page of NEW_PAGES) {
      const html = read(page);
      const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]);
      for (const href of hrefs) {
        if (href === '/sitemap-index.xml') continue;
        const redirected = redirects.find((r) => r.from === href);
        const target = redirected ? redirected.to : href;
        expect(resolveTarget(target), `${page} -> ${href}`).not.toBeNull();
      }
    }
  });

  it('home lists 5 featured and 5 archive projects in order', () => {
    const html = read('index.html');
    const featured = html.split('id="archive"')[0];
    const order = ['Mise 2.0', 'Homelab', 'NASA Picture of the Day 2.0', 'Furniture World Emailer', 'Photography Wall'];
    const positions = order.map((t) => featured.indexOf(t));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const archive = html.split('id="archive"')[1];
    for (const t of [
      'Mise 1.0',
      'NASA Picture of the Day 1.0',
      'Cocktail Recipe Search',
      'Owen Wilson',
      'CRUD To-Do List',
    ]) {
      expect(archive).toContain(t);
    }
  });

  it('links in a sentence have a space before them', () => {
    for (const page of NEW_PAGES) expect(read(page), page).not.toMatch(/[a-z,]<a /);
  });

  it('home introduces Nic once: the panel is a menu, the column has the intro (D26)', () => {
    const [panel, column] = read('index.html').split('<main');
    const nav = panel.match(/<nav aria-label="Main"[\s\S]*?<\/nav>/)?.[0] ?? '';
    expect([...nav.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1].trim())).toEqual([
      'Work',
      'About',
      'Résumé',
      'Contact',
    ]);
    expect(panel).toContain('mailto:info@nicledoux.dev');
    const contact = read('contact/index.html');
    expect(contact.match(/github\.com\/NicLedoux"/g)?.length, 'social links show once on contact').toBe(1);
    const body = panel.split('<body')[1];
    expect(body).not.toContain('software engineer');
    expect(column.match(/software engineer/g)?.length).toBe(1);
  });

  it('copies the 2022 site and leaves out excluded folders', () => {
    expect(existsSync(path.join(DIST, 'legacy/2022/index.html'))).toBe(true);
    expect(existsSync(path.join(DIST, 'legacy/2022/assets/portfolio/NASA_apod/index.html'))).toBe(true);
    expect(existsSync(path.join(DIST, 'legacy/2022/assets/portfolio/LevelGround'))).toBe(false); // D16
    expect(existsSync(path.join(DIST, 'legacy/2022/assets/portfolio/FurnitureWorld/index.html'))).toBe(true); // D24
    expect(existsSync(path.join(DIST, 'legacy/2022/netlify'))).toBe(false);
    expect(existsSync(path.join(DIST, 'legacy/2022/netlify.toml'))).toBe(false);
    expect(existsSync(path.join(DIST, 'legacy/2022/images/fulls/14.jpg'))).toBe(false);
    expect(existsSync(path.join(DIST, 'legacy/2022/images/PhotoThumbs/14.jpg'))).toBe(false);
    expect(existsSync(path.join(DIST, 'legacy/2022/assets/oldNicLedouxResume.pdf'))).toBe(false);
  });

  it('every redirect target exists', () => {
    for (const r of parseRedirects()) {
      // The only other address is the Photography Wall, which has its own repo (D35).
      if (r.to === 'https://photos.nicledoux.dev/') continue;
      const to = r.to.replace(':splat', 'index.html');
      expect(resolveTarget(to), `${r.from} -> ${r.to}`).not.toBeNull();
      expect(['301', '302']).toContain(r.status);
    }
  });

  it('sets noindex on /legacy/* and a CSP on all pages', () => {
    const headers = read('_headers');
    expect(headers).toMatch(/\/legacy\/\*\s*\n\s*X-Robots-Tag: noindex/);
    expect(headers).toMatch(/Content-Security-Policy: default-src 'self'/);
    expect(headers).toContain("frame-ancestors 'none'");
  });

  it('sitemap lists the new pages and not /legacy/', () => {
    const files = readdirSync(DIST).filter((f) => f.startsWith('sitemap') && f.endsWith('.xml'));
    const xml = files.map((f) => read(f)).join('\n');
    expect(xml).toContain('https://nicledoux.dev/about/');
    expect(xml).not.toContain('/legacy/');
  });

  it('carries over the resume PDF', () => {
    expect(existsSync(path.join(DIST, 'NicLedouxResume.pdf'))).toBe(true);
  });

  it('no published PDF has a phone number', () => {
    const pdfs = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((f) => /\.pdf$/i.test(f));
    expect(pdfs).toEqual(['NicLedouxResume.pdf']);
    const text = execFileSync('pdftotext', [path.join(DIST, pdfs[0]), '-'], { encoding: 'utf8' });
    // Not printed on failure, so a number cannot get into the CI log.
    expect(/\(?\d{3}\)?[\s.-]{0,3}\d{3}[\s.-]{0,3}\d{4}/.test(text), 'phone number found').toBe(false);
    expect(text).toContain('info@NicLedoux.dev');
  });

  it('generated images have no GPS or camera metadata', () => {
    const imgs = readdirSync(path.join(DIST, '_astro'))
      .filter((f) => /\.(jpe?g|webp|avif)$/.test(f))
      .map((f) => path.join(DIST, '_astro', f));
    expect(imgs.length).toBeGreaterThan(0);
    const out = execFileSync('exiftool', ['-q', '-q', '-T', '-GPSLatitude', '-Model', ...imgs], { encoding: 'utf8' });
    for (const line of out.trim().split('\n')) expect(line.replace(/[\t-]/g, '').trim()).toBe('');
  });

  it.each(['index.html', 'work/index.html', 'about/index.html', 'contact/index.html'])(
    '%s: the mobile LCP image candidate is <= 120 KB (spec/calc/lcp_budget.py)',
    (page) => {
      // Lighthouse mobile: 412 x 823 CSS px at DPR 1.75. sizes -> max(100vw, 50vh) = 412 px -> 721 px -> the 960w file.
      // The 1280w file is checked: it serves phones with DPR 3 and is the largest one a phone needs.
      const html = read(page);
      const set = html.match(/<link rel="preload"[^>]*imagesrcset="([^"]+)"/)?.[1] ?? '';
      const entry = set.split(', ').find((s) => s.endsWith(' 1280w'));
      expect(entry, 'a 1280w AVIF candidate').toBeTruthy();
      const size = statSync(path.join(DIST, entry!.split(' ')[0])).size;
      expect(size / 1024).toBeLessThanOrEqual(120);
    },
  );
});

describe('icons', () => {
  it('every icon that a page or the manifest names is in the build', () => {
    const hrefs = [
      ...read('index.html').matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(hrefs).toContain('/favicon.svg');
    expect(hrefs).toContain('/site.webmanifest');
    const { icons } = JSON.parse(read('site.webmanifest')) as { icons: { src: string }[] };
    for (const icon of [...hrefs, ...icons.map((i) => i.src)])
      expect(existsSync(path.join(DIST, icon)), icon).toBe(true);
  });
});
