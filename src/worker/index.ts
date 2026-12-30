// Worker for nicledoux.dev. Static files are served first; only /api/*, the APOD 2.0 page, and missing pages come here.
import { shareTags } from '../apod/share';
import { handleContact, type EmailSender } from './contact';
import { errorResponse, handleApod, loadPageData, prefillToday, type KvStore } from './apod';

// The parts of the Workers runtime that this file uses.
interface RewriterElement {
  setInnerContent(content: string, options?: { html: boolean }): void;
  setAttribute(name: string, value: string): void;
  append(content: string, options?: { html: boolean }): void;
}
declare class HTMLRewriter {
  on(selector: string, handlers: { element(el: RewriterElement): void }): HTMLRewriter;
  transform(response: Response): Response;
}

interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  APOD_CACHE: KvStore;
  API_LIMIT: Limiter;
  CONTACT_LIMIT: Limiter;
  EMAIL: EmailSender;
  /** Set in the Cloudflare dashboard, never in this repo. */
  TURNSTILE_SECRET?: string;
}

const PAGE = '/projects/nasa-apod/';
// The page waits less than the API: a slow NASA must not hold back the whole page.
const PAGE_TIMEOUT_MS = 3000;

async function underLimit(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  return (await env.API_LIMIT.limit({ key: ip })).success;
}

/** The static page plus the picture for its date: data, share tags, and an image preload (spec §4e). */
async function apodPage(request: Request, url: URL, env: Env): Promise<Response> {
  // The file on disk stays the same from day to day, so its ETag must not answer for this page.
  const plain = new Request(request);
  plain.headers.delete('If-None-Match');
  plain.headers.delete('If-Modified-Since');
  const asset = await env.ASSETS.fetch(plain);
  if (!asset.ok || request.method !== 'GET') return asset;

  const page = new Response(asset.body, asset);
  page.headers.delete('ETag');
  page.headers.set('Cache-Control', 'no-cache');
  if (!(await underLimit(request, env))) return page;

  let data;
  try {
    data = await loadPageData(url, { kv: env.APOD_CACHE, timeoutMs: PAGE_TIMEOUT_MS });
  } catch (error) {
    console.error('apod: page data failed', String(error));
  }
  if (!data) return page; // The viewer then asks the API itself.

  let rewriter = new HTMLRewriter().on('#apod-data', {
    element: (el) => void el.setInnerContent(JSON.stringify(data).replace(/</g, '\\u003c'), { html: true }),
  });
  if ('entry' in data) {
    const tags = shareTags(data.entry, url.searchParams.has('date') && !data.badDate);
    rewriter = rewriter
      .on('title', { element: (el) => void el.setInnerContent(tags.title) })
      .on('#apod-root .apod-stage', {
        element: (el) => void (tags.picture && el.setInnerContent(tags.picture, { html: true })),
      })
      .on('head', { element: (el) => void el.append(tags.preload, { html: true }) });
    for (const [selector, attribute, value] of tags.attributes)
      rewriter = rewriter.on(selector, { element: (el) => void el.setAttribute(attribute, value) });
  }
  return rewriter.transform(page);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === PAGE) return apodPage(request, url, env);
    if (url.pathname === '/api/contact')
      return handleContact(request, { email: env.EMAIL, limiter: env.CONTACT_LIMIT, secret: env.TURNSTILE_SECRET });
    if (url.pathname !== '/api/apod') return env.ASSETS.fetch(request);

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const res = errorResponse(405, 'Use GET.');
      res.headers.set('Allow', 'GET, HEAD');
      return res;
    }
    if (!(await underLimit(request, env))) return errorResponse(429, 'Too many requests. Wait a minute.', null, 60);

    return handleApod(url, { kv: env.APOD_CACHE });
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    console.log('apod prefill:', await prefillToday({ kv: env.APOD_CACHE }));
  },
};
