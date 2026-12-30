// Worker for nicledoux.dev. Static files are served first; only /api/* and missing pages come here.
import { errorResponse, handleApod, prefillToday, type KvStore } from './apod';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  APOD_CACHE: KvStore;
  API_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/api/apod') return env.ASSETS.fetch(request);

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const res = errorResponse(405, 'Use GET.');
      res.headers.set('Allow', 'GET, HEAD');
      return res;
    }
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.API_LIMIT.limit({ key: ip });
    if (!success) return errorResponse(429, 'Too many requests. Wait a minute.', null, 60);

    return handleApod(url, { kv: env.APOD_CACHE });
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    console.log('apod prefill:', await prefillToday({ kv: env.APOD_CACHE }));
  },
};
