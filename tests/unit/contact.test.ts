import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleContact, type ContactDeps } from '../../src/worker/contact';

// Test numbers refer to spec §3h-tests (Contact Form).
const SITE = 'https://nicledoux.dev';
const good = {
  name: 'Ann Lee',
  email: 'ann@example.com',
  message: 'Hello Nic,\r\nI like your photos.',
  leave_blank: '',
  'cf-turnstile-response': 'token',
};

const verdict = (body: unknown) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));
const pass = () => verdict({ success: true, hostname: 'nicledoux.dev' });

function setup(over: Partial<ContactDeps> = {}) {
  const send = vi.fn<ContactDeps['email']['send']>(async () => ({ messageId: '1' }));
  const deps = {
    email: { send },
    limiter: { limit: vi.fn(async () => ({ success: true })) },
    secret: 'secret',
    fetch: pass(),
    ...over,
  };
  return { deps, send };
}

function post(
  fields: Record<string, string> = {},
  init: { origin?: string | null; body?: string; type?: string } = {},
) {
  const headers = new Headers({
    'Content-Type': init.type ?? 'application/x-www-form-urlencoded',
    'CF-Connecting-IP': '203.0.113.7',
  });
  if (init.origin !== null) headers.set('Origin', init.origin ?? SITE);
  const body = init.body ?? new URLSearchParams({ ...good, ...fields }).toString();
  return new Request(`${SITE}/api/contact`, { method: 'POST', headers, body });
}

const location = (r: Response) => [r.status, r.headers.get('Location')];
const SENT = [303, '/contact/sent/'];
const error = (code: string) => [303, `/contact/?error=${code}`];

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => void (log = vi.spyOn(console, 'log').mockImplementation(() => {})));
afterEach(() => vi.restoreAllMocks());

describe('contact form Worker', () => {
  it('1, 2. sends one plain text email to Nic, with Reply-To set to the visitor', async () => {
    const { deps, send } = setup();
    expect(location(await handleContact(post(), deps))).toEqual(SENT);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toEqual({
      to: 'info@nicledoux.dev',
      from: { email: 'website@nicledoux.dev', name: 'nicledoux.dev contact form' },
      replyTo: 'ann@example.com',
      subject: 'Website contact from Ann Lee',
      text: 'Name: Ann Lee\nEmail: ann@example.com\n\nHello Nic,\nI like your photos.\n',
    });
  });

  it('3. removes line breaks from the name and limits the subject', async () => {
    const { deps, send } = setup();
    await handleContact(post({ name: 'Ann\r\nBcc: all@example.com' + 'x'.repeat(60) }), deps);
    const { subject, text } = send.mock.calls[0][0];
    expect(subject).toMatch(/^Website contact from Ann Bcc: all@example\.comx+$/);
    expect(subject.length).toBeLessThanOrEqual(80);
    expect(text.split('\n')[1]).toBe('Email: ann@example.com');
  });

  it('4. a filled trap field looks like success but sends nothing', async () => {
    const { deps, send } = setup();
    expect(location(await handleContact(post({ leave_blank: 'x' }), deps))).toEqual(SENT);
    expect(send).not.toHaveBeenCalled();
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['no name', { name: ' ' }],
    ['long name', { name: 'x'.repeat(101) }],
    ['short message', { message: 'Hi' }],
    ['long message', { message: 'x'.repeat(5001) }],
    ['no email', { email: '' }],
    ['long email', { email: `${'x'.repeat(250)}@a.co` }],
    ['email without a domain', { email: 'ann@example' }],
    ['two emails', { email: 'ann@example.com,bob@example.com' }],
    ['email with a header', { email: 'ann@example.com\r\nBcc: bob@example.com' }],
    ['email with a display name', { email: 'Ann <ann@example.com>' }],
  ])('5, 6. refuses: %s', async (_name, fields) => {
    const { deps, send } = setup();
    expect(location(await handleContact(post(fields), deps))).toEqual(error('fields'));
    expect(send).not.toHaveBeenCalled();
  });

  it('accepts a message of the full length in any language, with line breaks counted once', async () => {
    const { deps, send } = setup();
    expect(location(await handleContact(post({ message: '😀'.repeat(2500) }), deps))).toEqual(SENT);
    expect(location(await handleContact(post({ message: 'a\r\n'.repeat(2499) + 'ab' }), deps))).toEqual(SENT);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['no token', { 'cf-turnstile-response': '' }, pass()],
    [
      'a refused token',
      {},
      verdict({ success: false, hostname: 'nicledoux.dev', 'error-codes': ['timeout-or-duplicate'] }),
    ],
    ['8. a token from another site', {}, verdict({ success: true, hostname: 'evil.example' })],
  ])('7. spam check: %s', async (_name, fields, fetch) => {
    const { deps, send } = setup({ fetch });
    expect(location(await handleContact(post(fields), deps))).toEqual(error('check'));
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the secret, the token, and the address to Cloudflare only', async () => {
    const { deps } = setup();
    await handleContact(post(), deps);
    const [url, init] = vi.mocked(deps.fetch!).mock.calls[0];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(JSON.parse(init!.body as string)).toEqual({ secret: 'secret', response: 'token', remoteip: '203.0.113.7' });
  });

  it('9. refuses a post from another site, or with no origin', async () => {
    const { deps, send } = setup();
    expect(location(await handleContact(post({}, { origin: 'https://evil.example' }), deps))).toEqual(error('origin'));
    expect(location(await handleContact(post({}, { origin: null }), deps))).toEqual(error('origin'));
    expect(send).not.toHaveBeenCalled();
  });

  it('10, 11. refuses a huge body, another method, and another content type', async () => {
    const { deps, send } = setup();
    expect((await handleContact(post({}, { body: 'x'.repeat(81 * 1024) }), deps)).status).toBe(413);
    expect((await handleContact(new Request(`${SITE}/api/contact`), deps)).status).toBe(405);
    expect((await handleContact(post({}, { type: 'application/json' }), deps)).status).toBe(415);
    expect(send).not.toHaveBeenCalled();
  });

  it('12. over the limit: sends nothing', async () => {
    const { deps, send } = setup({ limiter: { limit: async () => ({ success: false }) } });
    expect(location(await handleContact(post(), deps))).toEqual(error('busy'));
    expect(send).not.toHaveBeenCalled();
  });

  it('13. says so when the email, the spam check, or the secret fails', async () => {
    const bad = Object.assign(new Error('ann@example.com refused'), { code: 'E_DELIVERY_FAILED' });
    const down = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('network')));
    for (const over of [
      { email: { send: async () => Promise.reject(bad) } },
      { fetch: down },
      { secret: undefined },
    ] as Partial<ContactDeps>[])
      expect(location(await handleContact(post(), setup(over).deps))).toEqual(error('send'));
  });

  it('14. logs never hold the name, the email, or the message', async () => {
    const bad = Object.assign(new Error('ann@example.com refused'), { code: 'E_DELIVERY_FAILED' });
    await handleContact(post(), setup().deps);
    await handleContact(post({ message: 'Hi' }), setup().deps);
    await handleContact(post(), setup({ email: { send: async () => Promise.reject(bad) } }).deps);
    const text = JSON.stringify(log.mock.calls);
    expect(log).toHaveBeenCalledTimes(3);
    expect(text).not.toMatch(/ann|lee|hello|photos|Hi"/i);
  });
});
