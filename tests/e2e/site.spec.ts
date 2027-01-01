// Browser tests. Spec §3e (PortfolioCI 6-7), §3g (SiteDesign 1-3, 9-11, 16-20), §7a (Security 2).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PANEL_PAGES = ['/', '/work/', '/about/', '/contact/'];
const ALL_PAGES = [...PANEL_PAGES, '/projects/nasa-apod/'];

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('layout', () => {
  for (const path of PANEL_PAGES) {
    test(`${path}: panel stays fixed while the column scrolls at >= 960 px`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      const panel = page.locator('header.panel');
      const before = await panel.boundingBox();
      await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(200);
      const after = await panel.boundingBox();
      expect(before!.width).toBe(320);
      // Every line of panel text fits inside the panel's 32 px padding.
      const textRight = await panel.evaluate((el) =>
        Math.max(...[...el.querySelectorAll('a, .caption')].map((n) => n.getBoundingClientRect().right)),
      );
      expect(textRight).toBeLessThanOrEqual(320 - 32);
      // At the page bottom, a fractional page height can move the panel by less than 1 px.
      expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
      expect(after!.height).toBe(900);
    });

    test(`${path}: photo becomes a header below 960 px, no sideways scroll at 320 px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      const box = await page.locator('header.panel').boundingBox();
      expect(box!.width).toBe(320);
      expect(box!.height).toBeGreaterThanOrEqual(640 * 0.33 - 1);
      await noSidewaysScroll(page);
    });
  }

  test('/projects/nasa-apod/ has no photo panel and no sideways scroll at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/projects/nasa-apod/');
    await expect(page.locator('header.panel')).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test('200% zoom (720 px wide viewport for a 1440 px screen) loses no content', async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 450 });
    await page.goto('/');
    await noSidewaysScroll(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});

test.describe('accessibility', () => {
  for (const path of ALL_PAGES) {
    for (const width of [1440, 390]) {
      test(`${path} at ${width}px: no serious or critical axe issues`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
      });
    }
  }

  test('skip link is the first focusable element and moves focus to main', async ({ page }) => {
    await page.goto('/about/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('keyboard: every link can be reached with Tab and shows a focus outline', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const total = await page.locator('a[href]').count();
    const seen = new Set<string>();
    for (let i = 0; i < total + 2; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        const after = getComputedStyle(el, '::after');
        return {
          key: `${el.tagName}:${el.getAttribute('href')}:${el.textContent?.trim()}`,
          outlined: s.outlineStyle !== 'none' || after.outlineStyle !== 'none',
        };
      });
      if (!info) continue;
      expect(info.outlined, info.key).toBe(true);
      seen.add(info.key);
    }
    expect(seen.size).toBe(total);
  });

  test('reduced motion turns off view transitions', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/');
    const ms = await page.evaluate(() => getComputedStyle(document.documentElement).transitionDuration);
    expect(parseFloat(ms)).toBeLessThan(0.05);
    await context.close();
  });

  for (const [width, height] of [
    [1440, 900],
    [1024, 480],
    [390, 844],
  ]) {
    test(`text over the photo sits on >= 0.62 black at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const path of PANEL_PAGES) {
        await page.goto(path);
        const blocks = await page.evaluate(() => {
          const alpha = (css: string) =>
            Math.max(...[...css.matchAll(/rgba\(0, 0, 0, ([\d.]+)\)/g)].map((m) => parseFloat(m[1])));
          const base = alpha(getComputedStyle(document.querySelector('.panel-scrim')!).backgroundColor);
          return ['.panel-top', '.panel-bottom'].map((sel) => {
            const before = getComputedStyle(document.querySelector(sel)!, '::before');
            // The fade must stay outside the text block: its length equals the overhang on that side.
            const overhang = -parseFloat(sel === '.panel-top' ? before.bottom : before.top);
            const fade = parseFloat(before.backgroundImage.match(/([\d.]+)px\)$/)?.[1] ?? 'NaN');
            return { black: 1 - (1 - base) * (1 - alpha(before.backgroundImage)), overhang, fade };
          });
        });
        for (const b of blocks) {
          expect(b.black, path).toBeGreaterThanOrEqual(0.62);
          expect(b.fade, path).toBeLessThanOrEqual(b.overhang);
        }
      }
    });
  }
});

test.describe('legacy site and headers', () => {
  test('/legacy/2022/ renders with its CSS and images', async ({ page }) => {
    const failed: string[] = [];
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (u.host === 'localhost:8787' && r.status() >= 400) failed.push(`${r.status()} ${u.pathname}`);
    });
    await page.goto('/legacy/2022/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#title')).toHaveText('Nic Ledoux');
    expect(failed).toEqual([]);
  });

  test('legacy short links redirect, and photography goes to the new app', async ({ request }) => {
    const cases: [string, string][] = [
      ['/legacy/wow/', '/legacy/2022/assets/portfolio/wow/'],
      ['/legacy/nasa-apod-v1/', '/legacy/2022/assets/portfolio/NASA_apod/'],
      ['/legacy/furniture-world/', '/legacy/2022/assets/portfolio/FurnitureWorld/'],
      ['/legacy/2022/assets/portfolio/nasa_apod/', '/legacy/2022/assets/portfolio/NASA_apod/'],
      ['/legacy/photography/', 'https://photos.nicledoux.dev/'],
      ['/legacy/2022/assets/portfolio/photography/index.html', 'https://photos.nicledoux.dev/'],
      ['/legacy/2022/assets/portfolio/Photography/index.html', 'https://photos.nicledoux.dev/'],
    ];
    for (const [from, to] of cases) {
      const r = await request.get(from, { maxRedirects: 0 });
      expect(r.status(), from).toBe(301);
      const location = r.headers()['location'];
      expect(to.startsWith('/') ? new URL(location, 'http://x').pathname : location, from).toBe(to);
    }
  });

  test('Level Ground is gone (D16)', async ({ request }) => {
    const r = await request.get('/legacy/2022/assets/portfolio/LevelGround/index.html');
    expect(r.status()).toBe(404);
  });

  test('/legacy/* is noindex; new pages are indexable and have security headers', async ({ request }) => {
    const legacy = await request.get('/legacy/2022/');
    expect(legacy.headers()['x-robots-tag']).toBe('noindex');
    const home = await request.get('/');
    const h = home.headers();
    expect(h['x-robots-tag']).toBeUndefined();
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['strict-transport-security']).toContain('max-age=31536000');
  });

  test('new pages load with no CSP violations or console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    for (const path of ALL_PAGES) await page.goto(path);
    expect(errors).toEqual([]);
  });

  test('unknown paths return the 404 page', async ({ request }) => {
    const r = await request.get('/does-not-exist/');
    expect(r.status()).toBe(404);
    expect(await r.text()).toContain('Page not found');
  });
});

// Uses fixed API answers, so the test does not depend on NASA (spec §4d, tests 15, 18, 19, 22, 25).
test.describe('APOD', () => {
  const MEDIA = 'https://assets.science.nasa.gov/test';
  const base = { date: '2026-12-29', title: 'Test entry', explanation: 'About it.', copyright: 'Ann Lee' };
  const cases = [
    { name: 'picture', body: { media_type: 'image', url: `${MEDIA}/a.jpg`, hdurl: `${MEDIA}/a.jpg` }, shows: 'img' },
    { name: 'video file', body: { media_type: 'video', url: `${MEDIA}/a.mp4` }, shows: '#videoContainer' },
    {
      name: 'YouTube video',
      body: { media_type: 'video', url: 'https://www.youtube-nocookie.com/embed/abc' },
      shows: '#iframeContainer',
    },
    { name: 'lost picture', body: { media_type: 'other', url: 'https://science.nasa.gov/x/' }, shows: null },
  ];
  for (const { name, body, shows } of cases)
    test(`1.0 shows a ${name} on open`, async ({ page }) => {
      await page.route(/nasa\.gov|youtube/, (route) => route.fulfill({ status: 200, body: '' }));
      await page.route('**/api/apod*', (route) => route.fulfill({ json: { ...base, ...body } }));
      await page.goto('/legacy/nasa-apod-v1/');
      await expect(page.locator('#title')).toHaveText('Test entry');
      await expect(page.locator('#displayDate')).toHaveText('Tuesday, December 29, 2026');
      for (const box of ['img', '#videoContainer', '#iframeContainer'])
        if (box === shows) await expect(page.locator(box).first()).not.toHaveClass(/hidden/);
        else await expect(page.locator(box).first()).toHaveClass(/hidden/);
    });

  test('the API answers in the browser, and bad dates get a clear error', async ({ request }) => {
    const res = await request.get('/api/apod?date=2026-13-40', { headers: { 'Sec-Fetch-Mode': 'navigate' } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toContain('YYYY-MM-DD');
    const missing = await request.get('/no-such-page/');
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toContain('<html');
  });
});

for (const width of [320, 390, 768, 1440]) {
  test(`the home introduction uses the available width at ${width} px (D31)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const intro = (await page.locator('.intro').boundingBox())!;
    const bio = (await page.locator('.intro .lede').boundingBox())!;
    const portrait = (await page.getByAltText(/^Nic Ledoux, smiling/).boundingBox())!;
    expect(bio.width).toBeGreaterThan(intro.width * (width < 720 ? 0.95 : 0.55));
    expect(Math.abs(portrait.width - portrait.height)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
