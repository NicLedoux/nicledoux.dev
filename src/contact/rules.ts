// Limits and messages that the page and the Worker share (spec §3h).
export const LIMITS = { name: 100, email: 254, messageMin: 10, messageMax: 5000 } as const;

/** Hidden field for bots. The name must not look like a real field, or browsers can fill it in. */
export const TRAP_FIELD = 'leave_blank';

export const TOKEN_FIELD = 'cf-turnstile-response';

export type ErrorCode = 'origin' | 'fields' | 'busy' | 'check' | 'send';

export const ERRORS: Record<ErrorCode, string> = {
  origin: 'Your message was not sent. Reload this page and try again, or email me.',
  fields: 'Your message was not sent. Check your name, your email address, and your message, then try again.',
  busy: 'Your message was not sent. There were too many tries. Wait a minute, then try again.',
  check: 'Your message was not sent, because the spam check did not finish. Try again, or email me.',
  send: 'Your message was not sent. Something went wrong on my side. Try again later, or email me.',
};
