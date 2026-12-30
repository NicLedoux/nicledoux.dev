// POST /api/contact: checks a contact form post and emails it to Nic (spec §3h). Stores nothing.
import { LIMITS, TOKEN_FIELD, TRAP_FIELD, type ErrorCode } from '../contact/rules';

export interface EmailSender {
  send(message: {
    to: string;
    from: { email: string; name: string };
    replyTo: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

export interface ContactDeps {
  email: EmailSender;
  limiter: { limit(options: { key: string }): Promise<{ success: boolean }> };
  secret: string | undefined;
  fetch?: typeof fetch;
}

const TO = 'info@nicledoux.dev';
const FROM = { email: 'website@nicledoux.dev', name: 'nicledoux.dev contact form' };
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5000;
// 5,000 characters can be 60 KB: one character is up to 12 bytes in a form post.
const MAX_BODY_BYTES = 80 * 1024;

const redirect = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, 'Cache-Control': 'no-store' } });

const plain = (status: number, text: string, headers: Record<string, string> = {}) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } });

/** Log the result code only. Never log the name, the email, or the message. */
function fail(code: ErrorCode, detail = ''): Response {
  console.log('contact:', code, detail);
  return redirect(`/contact/?error=${code}`);
}

async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** One line of text: line breaks and other control characters become spaces. */
// eslint-disable-next-line no-control-regex
const oneLine = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();

const isEmail = (text: string) => /^[^\s@<>()[\]\\,;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(text);

interface Verdict {
  success?: boolean;
  hostname?: string;
  'error-codes'?: string[];
  metadata?: { result_with_testing_key?: boolean };
}

async function passesCheck(token: string, request: Request, deps: ContactDeps): Promise<string | null> {
  if (!token) return 'no token';
  const response = await (deps.fetch ?? fetch)(VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: deps.secret,
      response: token,
      remoteip: request.headers.get('CF-Connecting-IP') ?? undefined,
    }),
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  });
  const verdict = (await response.json()) as Verdict;
  if (!verdict.success) return (verdict['error-codes'] ?? []).join(',') || 'refused';
  // The test secret answers with example.com. The live secret never sets this flag.
  if (verdict.metadata?.result_with_testing_key) return null;
  return verdict.hostname === new URL(request.url).hostname ? null : 'other hostname';
}

export async function handleContact(request: Request, deps: ContactDeps): Promise<Response> {
  if (request.method !== 'POST') return plain(405, 'Use POST.', { Allow: 'POST' });
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded'))
    return plain(415, 'Send a form.');
  if (request.headers.get('Origin') !== new URL(request.url).origin) return fail('origin');

  const body = await readBody(request);
  if (body === null) return plain(413, 'The message is too long.');
  const form = new URLSearchParams(body);

  if (form.get(TRAP_FIELD)) {
    console.log('contact: trap');
    return redirect('/contact/sent/');
  }

  const name = oneLine(form.get('name') ?? '');
  const email = (form.get('email') ?? '').trim();
  // Forms send each line break as two characters. Count it as one, like the page does.
  const message = (form.get('message') ?? '').replace(/\r\n?/g, '\n').trim();
  if (!name || name.length > LIMITS.name) return fail('fields', 'name');
  if (email.length > LIMITS.email || !isEmail(email)) return fail('fields', 'email');
  if (message.length < LIMITS.messageMin || message.length > LIMITS.messageMax) return fail('fields', 'message');

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!(await deps.limiter.limit({ key: ip })).success) return fail('busy');

  if (!deps.secret) return fail('send', 'no secret');
  try {
    const problem = await passesCheck(form.get(TOKEN_FIELD) ?? '', request, deps);
    if (problem) return fail('check', problem);
  } catch (error) {
    return fail('send', error instanceof Error ? error.name : 'verify');
  }

  try {
    await deps.email.send({
      to: TO,
      from: FROM,
      replyTo: email,
      subject: `Website contact from ${name}`.slice(0, 80),
      text: `Name: ${name}\nEmail: ${email}\n\n${message}\n`,
    });
  } catch (error) {
    // The code is safe to log. The error text can hold an address.
    return fail('send', String((error as { code?: string }).code ?? 'unknown'));
  }
  console.log('contact: sent');
  return redirect('/contact/sent/');
}
