// Contact form behavior: loads the spam check late, shows errors, and keeps a draft (spec §3h).
import { ERRORS, TOKEN_FIELD, type ErrorCode } from './rules';

interface Turnstile {
  render(target: HTMLElement, options: Record<string, unknown>): string;
}

const DRAFT = 'contact-draft';
const FIELDS = ['name', 'email', 'message'] as const;
// Cloudflare's public test key. It always passes, and only the test secret accepts its tokens.
const TEST_KEY = '1x00000000000000000000AA';

const form = document.querySelector<HTMLFormElement>('#contact-form')!;
const error = document.querySelector<HTMLElement>('#form-error')!;
const status = document.querySelector<HTMLElement>('#form-status')!;
const button = form.querySelector('button')!;
const check = form.querySelector<HTMLElement>('#spam-check')!;

const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
const hasToken = () => !!field(TOKEN_FIELD)?.value;

let loading = false;
let waiting = false;

function showError(code: ErrorCode) {
  waiting = false;
  status.textContent = '';
  button.disabled = false;
  error.textContent = ERRORS[code];
  error.hidden = false;
  error.focus();
}

function loadCheck() {
  if (loading) return;
  loading = true;
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const failed = () => {
    if (waiting) showError('check');
  };
  script.onerror = () => {
    loading = false;
    script.remove();
    failed();
  };
  script.onload = () => {
    (window as unknown as { turnstile: Turnstile }).turnstile.render(check, {
      sitekey: location.hostname === 'localhost' ? TEST_KEY : check.dataset.sitekey,
      action: 'contact',
      // Most visitors see nothing. The box appears only when Cloudflare needs a click.
      appearance: 'interaction-only',
      size: 'flexible',
      callback: () => {
        if (waiting) form.requestSubmit();
      },
      'error-callback': failed,
    });
  };
  document.head.append(script);
}

form.addEventListener('focusin', loadCheck, { once: true });

form.addEventListener('submit', (event) => {
  sessionStorage.setItem(DRAFT, JSON.stringify(FIELDS.map((name) => field(name)!.value)));
  error.hidden = true;
  if (hasToken()) {
    status.textContent = 'Sending…';
    button.disabled = true;
    return;
  }
  // The check is not ready. Send as soon as it is.
  event.preventDefault();
  waiting = true;
  status.textContent = 'Checking for spam…';
  loadCheck();
});

// The browser can bring back an old copy of the page with the button off.
addEventListener('pageshow', () => {
  button.disabled = false;
  status.textContent = '';
});

const code = new URLSearchParams(location.search).get('error');
if (code && Object.hasOwn(ERRORS, code)) {
  const draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? '[]') as string[];
  FIELDS.forEach((name, i) => (field(name)!.value ||= draft[i] ?? ''));
  history.replaceState(null, '', location.pathname);
  showError(code as ErrorCode);
}
