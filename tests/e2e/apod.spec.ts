// APOD 2.0 in the browser. Numbers refer to spec §4e (UI = ApodUI, S = ApodShareMeta).
// Page loads use the entries from scripts/seed-test-kv.mjs. Other answers are mocked here.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PAGE = '/projects/nasa-apod/';
const title = (page: Page) => page.locator('.apod-text h2');
const button = (page: Page, name: RegExp | string) => page.getByRole('button', { name });

test.beforeEach(async ({ page }) => {
  await page.route(/nasa\.gov/, (route) => route.fulfill({ path: 'public/og-default.jpg' }));
  await page.route(/youtube/, (route) => route.fulfill({ body: 'player', contentType: 'text/html' }));
});

test('UI 1, 2, 4, S6: buttons, arrow keys, and Back move between days', async ({ page }) => {
  await page.goto(PAGE);
  await expect(title(page)).toHaveText('Test Today');
  await expect(button(page, /Next/)).toHaveAttribute('aria-disabled', 'true');
  await button(page, /Previous/).click();
  await expect(title(page)).toHaveText('Test Yesterday');
  await expect(page).toHaveURL(/\?date=\d{4}-\d\d-\d\d$/);
  await expect(page).toHaveTitle('Test Yesterday · NASA Picture of the Day · Nic Ledoux');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Test Today');
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('Test Yesterday');
  await page.goBack();
  await expect(title(page)).toHaveText('Test Today');
});

test('UI 2: Previous stops at the first day', async ({ page }) => {
  await page.goto(`${PAGE}?date=1995-06-16`);
  await expect(button(page, /Previous/)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.apod-stage')).toContainText('can’t be shown here'); // UI 14
  await expect(page.locator('.apod-stage a')).toHaveAttribute('href', 'https://science.nasa.gov/apod/');
});

test('fast clicks count each day, and only the last one shows', async ({ page }) => {
  const asked: string[] = [];
  await page.route('**/api/apod?date=*', async (route) => {
    const date = new URL(route.request().url()).searchParams.get('date')!;
    asked.push(date);
    // The first answer comes last.
    await new Promise((done) => setTimeout(done, date === '2025-07-03' ? 600 : 50));
    await route
      .fulfill({
        json: { date, title: `Day ${date}`, media_type: 'other', url: '', explanation_html: '', permalink: '' },
      })
      .catch(() => {});
  });
  await page.goto(`${PAGE}?date=2025-07-04`);
  for (let i = 0; i < 3; i++) await button(page, /Previous/).click();
  await expect(title(page)).toHaveText('Day 2025-07-01');
  await page.waitForTimeout(700);
  await expect(title(page)).toHaveText('Day 2025-07-01');
  expect(asked).toEqual(['2025-07-03', '2025-07-02', '2025-07-01']);
});

test('UI 3: the date box loads a date on Enter, and arrow keys stay in the box', async ({ page }) => {
  await page.goto(PAGE);
  const box = page.getByLabel('Date', { exact: true });
  await box.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('Test Today');
  await box.pressSequentially('07042025');
  await expect(title(page)).toHaveText('Test Today');
  await page.keyboard.press('Enter');
  await expect(title(page)).toContainText('Galaxy');
});

test('UI 5, S1, S5: a dated link has its own tags before any script runs', async ({ page, request }) => {
  const html = await (await request.get(`${PAGE}?date=2025-07-04`)).text();
  expect(html).toContain('<title>Test &lt;/script&gt; "Galaxy" &amp; Cluster · NASA Picture of the Day · Nic Ledoux');
  expect(html).toMatch(/og:url" content="https:\/\/nicledoux\.dev\/projects\/nasa-apod\/\?date=2025-07-04"/);
  expect(html).toMatch(/og:image" content="https:\/\/assets\.science\.nasa\.gov\/dynamicimage\/[^"]*w=1200/);
  const description = html.match(/<meta property="og:description" content="([^"]*)"/)![1];
  expect(description.replace(/&\w+;/g, '"').length).toBeLessThanOrEqual(160);
  await page.goto(`${PAGE}?date=2025-07-04`);
  await expect(title(page)).toHaveText('Test </script> "Galaxy" & Cluster');
});

test('S2, S3: today and a video get the right tags, and a changed day is never a 304', async ({ request }) => {
  const res = await request.get(PAGE);
  const html = await res.text();
  expect(html).toContain('<title>Test Today');
  expect(html).toContain('rel="preload" as="image"');
  expect(res.headers()['etag']).toBeUndefined();
  expect(res.headers()['cache-control']).toBe('no-cache');
  expect(res.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(await (await request.get(`${PAGE}?date=2025-07-05`)).text()).toMatch(/og:image" content="[^"]*gaia-frame/);
});

for (const bad of ['abc', '2999-01-01'])
  test(`UI 6, S4: ?date=${bad} shows today and a short notice`, async ({ page }) => {
    await page.goto(`${PAGE}?date=${bad}`);
    await expect(title(page)).toHaveText('Test Today');
    await expect(page.locator('.apod-notice')).toContainText('today’s picture');
  });

test('UI 7, 17: full size opens by keyboard, closes three ways, and returns focus', async ({ page }) => {
  await page.goto(PAGE);
  const picture = button(page, /Open full size/);
  const dialog = page.getByRole('dialog');
  const close = [
    () => page.keyboard.press('Escape'),
    () => button(page, 'Close').click(),
    () => page.mouse.click(10, 300),
  ];
  for (const how of close) {
    await picture.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('img:visible')).toHaveAttribute('src', /content\/dam.*uranus\.jpg$/);
    await page.keyboard.press('ArrowLeft');
    await how();
    await expect(dialog).toHaveCount(0);
    await expect(picture).toBeFocused();
    await expect(title(page)).toHaveText('Test Today');
  }
});

test('UI 8, 13: videos use a player and have no full-size view', async ({ page }) => {
  await page.goto(`${PAGE}?date=2025-07-05`);
  await expect(page.locator('.apod-stage iframe')).toHaveAttribute('title', 'Test Player');
  await expect(button(page, /Open full size/)).toHaveCount(0);
  await button(page, /Next/).click();
  await expect(page.locator('.apod-stage video')).toHaveAttribute('controls', '');
});

test('UI 9: nothing moves while a new day loads', async ({ page }) => {
  await page.goto(PAGE);
  await expect(title(page)).toBeVisible();
  // Measured on the page, not the screen: the click can scroll the button into view.
  const box = () =>
    page.locator('.apod-controls').evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      return [top + scrollY, height];
    });
  const before = await box();
  await page.route('**/api/apod?date=*', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await button(page, /Previous/).click();
  await expect(page.locator('.apod-stage')).toHaveAttribute('aria-busy', 'true');
  expect(await box()).toEqual(before);
  await expect(title(page)).toHaveText('Test Yesterday');
  expect(await box()).toEqual(before);
});

test('UI 10: a banner names the date when today is not ready', async ({ page }) => {
  await page.route('**/api/apod?date=*', (route) =>
    route.fulfill({
      headers: { 'X-Apod-Source': 'latest' },
      json: { date: '2025-07-01', title: 'Older', media_type: 'other', url: '', explanation_html: '', permalink: '' },
    }),
  );
  await page.goto(PAGE);
  await button(page, /Previous/).click();
  await expect(page.locator('.apod-notice')).toContainText('Tuesday, July 1, 2025');
  await expect(button(page, /Next/)).toHaveAttribute('aria-disabled', 'true');
});

test('UI 11, 12: a gap and an outage have their own messages, and a way on', async ({ page }) => {
  let status = 404;
  await page.route('**/api/apod?date=*', (route) => route.fulfill({ status, json: {} }));
  await page.route('**/api/apod?random=1', (route) => route.fallback());
  await page.goto(PAGE);
  await button(page, /Previous/).click();
  await expect(page.locator('.apod-stage')).toContainText('No picture for this date');
  status = 503;
  await button(page, /Previous/).click();
  await expect(page.locator('.apod-stage')).toContainText('isn’t answering');
  await button(page, 'Show a random saved picture').click();
  await expect(title(page)).toContainText('Test');
});

test('UI 15: Surprise me skips lost pictures and updates the link', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/apod?date=*', (route) => {
    calls++;
    const date = new URL(route.request().url()).searchParams.get('date')!;
    const media_type = calls === 1 ? 'other' : 'video';
    return route.fulfill({
      json: {
        date,
        title: `Pick ${calls}`,
        media_type,
        url: 'https://www.youtube-nocookie.com/embed/x',
        explanation_html: '',
        permalink: '',
      },
    });
  });
  await page.goto(PAGE);
  await button(page, 'Surprise me').click();
  await expect(title(page)).toHaveText('Pick 2');
  await expect(page).toHaveURL(/\?date=20/);
});

test('UI 16, 18: links, credit, and alt text', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('.apod-explanation a')).toHaveAttribute('target', '_blank');
  await expect(page.locator('.apod-credit')).toContainText('Ann Lee');
  await expect(page.getByRole('link', { name: 'View on NASA' })).toBeVisible();
  await expect(page.getByAltText('A bright planet inside thin rings.')).toBeVisible();
  await button(page, /Previous/).click();
  await expect(page.getByAltText('Test Yesterday')).toBeVisible();
});

test('uses the original picture if the NASA resizer fails', async ({ page }) => {
  await page.route(/dynamicimage/, (route) => route.fulfill({ status: 404 }));
  await page.goto(PAGE);
  await expect(page.locator('.apod-picture img.is-loaded')).toHaveAttribute('src', /content\/dam/);
});

test('asks the API itself when the page has no data', async ({ page }) => {
  await page.route(`**${PAGE}`, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/(id="apod-data">)[^<]*/, '$1');
    await route.fulfill({ response: res, body });
  });
  await page.goto(PAGE);
  await expect(title(page)).toHaveText('Test Today');
});

test('no sideways scroll at 320 px, and no axe issues in the full-size view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(PAGE);
  await expect(title(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await button(page, /Open full size/).click();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
});
