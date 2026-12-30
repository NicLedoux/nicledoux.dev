import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Spec §3h-tests 15-18. The widget is a stand-in, so these tests do not depend on Cloudflare's script.
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/**';
const widget = (delay = 0) => `window.turnstile = { render(el, o) { setTimeout(() => {
  const i = document.createElement('input');
  i.type = 'hidden'; i.name = 'cf-turnstile-response'; i.value = 'XXXX.DUMMY.TOKEN.XXXX';
  el.append(i); o.callback(i.value); }, ${delay}); return '1'; } };`;

async function open(page: Page, path = '/contact/', delay = 0) {
  await page.route(SCRIPT, (r) => r.fulfill({ contentType: 'text/javascript', body: widget(delay) }));
  await page.goto(path);
}

async function fill(page: Page) {
  await page.getByLabel('Name').fill('Ann Lee');
  await page.getByLabel('Your email').fill('ann@example.com');
  await page.getByLabel('Message').fill('Hello Nic, I like your photos.');
}

/** Answers the post in place of the Worker. */
const answer = (page: Page, to: string) =>
  page.route('**/api/contact', (r) =>
    r.fulfill({ contentType: 'text/html', body: `<meta http-equiv="refresh" content="0;url=${to}">` }),
  );

test('15. the form works with the keyboard only', async ({ page }) => {
  await open(page);
  await page.getByLabel('Name').focus();
  await page.keyboard.type('Ann Lee');
  await page.keyboard.press('Tab');
  await page.keyboard.type('ann@example.com');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Hello Nic, I like your photos.');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Send message' })).toBeFocused();
  await answer(page, '/contact/sent/');
  const post = page.waitForRequest('**/api/contact');
  await page.keyboard.press('Enter');
  const data = new URLSearchParams((await post).postData()!);
  expect(Object.fromEntries(data)).toEqual({
    name: 'Ann Lee',
    email: 'ann@example.com',
    message: 'Hello Nic, I like your photos.',
    leave_blank: '',
    'cf-turnstile-response': 'XXXX.DUMMY.TOKEN.XXXX',
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Thanks, I got your message.');
  await expect.poll(() => page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('a fast visitor: the form waits for the spam check, then sends by itself', async ({ page }) => {
  await open(page, '/contact/', 1000);
  await answer(page, '/contact/sent/');
  await fill(page);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('status')).toHaveText('Checking for spam…');
  await expect(page).toHaveURL(/\/contact\/sent\/$/);
});

test('when the spam check cannot load, the page says so and keeps the text', async ({ page }) => {
  await page.route(SCRIPT, (r) => r.abort());
  await page.goto('/contact/');
  await fill(page);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('alert')).toContainText('the spam check did not finish');
  await expect(page.getByLabel('Message')).toHaveValue('Hello Nic, I like your photos.');
});

for (const code of ['origin', 'fields', 'busy', 'check', 'send']) {
  test(`16, 18. error "${code}" gets focus, keeps the draft, and passes axe`, async ({ page }) => {
    await open(page);
    await answer(page, `/contact/?error=${code}`);
    await fill(page);
    await page.getByRole('button', { name: 'Send message' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toBeFocused();
    await expect(alert).toContainText('Your message was not sent');
    await expect(page.getByLabel('Name')).toHaveValue('Ann Lee');
    await expect(page.getByLabel('Your email')).toHaveValue('ann@example.com');
    await expect(page.getByLabel('Message')).toHaveValue('Hello Nic, I like your photos.');
    await expect(page).toHaveURL(/\/contact\/$/);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('an unknown error code shows nothing', async ({ page }) => {
  await open(page, '/contact/?error=<b>x</b>');
  await expect(page.locator('#form-error')).toBeHidden();
});

test('17. nothing loads from Cloudflare before the visitor uses the form', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (r) => r.url().includes('challenges.cloudflare.com') && calls.push(r.url()));
  await open(page);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(500);
  expect(calls).toEqual([]);
  await page.getByLabel('Name').focus();
  await expect.poll(() => calls.length).toBe(1);
});

test('the real Worker refuses a post with no token, and a trap post looks like success', async ({
  request,
  baseURL,
}) => {
  const headers = { Origin: baseURL! };
  const form = { name: 'Ann', email: 'ann@example.com', message: 'Hello from a test.' };
  const none = await request.post('/api/contact', { form, headers, maxRedirects: 0 });
  expect([none.status(), none.headers().location]).toEqual([303, '/contact/?error=check']);
  const trap = await request.post('/api/contact', { form: { ...form, leave_blank: 'x' }, headers, maxRedirects: 0 });
  expect([trap.status(), trap.headers().location]).toEqual([303, '/contact/sent/']);
});

test('18. the sent page passes axe and stays out of search engines', async ({ page }) => {
  await page.goto('/contact/sent/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
