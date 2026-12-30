import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorResponse, handleApod, prefillToday, type KvStore } from '../../src/worker/apod';
import { easternToday } from '../../src/apod/dates';
import worker from '../../src/worker/index';
import { normalize, sanitizeHtml, type NasaEntry } from '../../src/worker/normalize';

// Test numbers refer to spec §4d (ApodWorker) and §7a (Security).
const NOW = new Date('2026-12-29T18:00:00Z');
const ASSETS = 'https://assets.science.nasa.gov/content/dam';

const nasa = (over: Partial<NasaEntry> = {}): NasaEntry => ({
  date: '2026-12-29',
  title: 'Rings &amp; Moons',
  permalink: 'https://science.nasa.gov/image-article/rings/',
  media_type: 'image',
  explanation:
    '<strong>Explanation:</strong> See <a href="https://science.nasa.gov/webb/">Webb</a> , it\u2019s big.<br><br><strong>Tomorrow\'s picture:</strong> a star',
  credit: '<b> Image Credit &amp; Copyright: </b> <a href="https://x.example/">Ann Lee</a>',
  alt: 'Rings.',
  hdurl: `${ASSETS}/uranus.jpg`,
  basic_html: '<html><body></body></html>',
  ...over,
});

function fakeKv(entries: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  const kv = {
    get: vi.fn(async (key: string) => (data.has(key) ? JSON.parse(data.get(key)!) : null)),
    put: vi.fn(async (key: string, value: string) => void data.set(key, value)),
    list: vi.fn(async ({ prefix }: { prefix: string }) => ({
      keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
      list_complete: true,
    })),
  };
  return kv satisfies KvStore;
}

const reply = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const down = () => reply({ secret: 'upstream detail' }, 503);
const ask = (query: string, kv: KvStore, fetchFn: typeof fetch, extra: { now?: Date; timeoutMs?: number } = {}) =>
  handleApod(new URL(`https://nicledoux.dev/api/apod${query}`), { kv, fetch: fetchFn, now: NOW, ...extra });

const dateKey = (d: string) => `apod:v1:date:${d}`;
const stored = (date: string) => normalize(nasa({ date }));

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('cache and upstream', () => {
  it('1: serves a cached date without calling NASA', async () => {
    const f = reply(nasa());
    const res = await ask('?date=2025-07-04', fakeKv({ [dateKey('2025-07-04')]: stored('2025-07-04') }), f);
    expect(res.headers.get('X-Apod-Source')).toBe('cache');
    expect(f).not.toHaveBeenCalled();
  });

  it('2: stores a new date, and the second request is a cache hit', async () => {
    const kv = fakeKv();
    const f = reply(nasa({ date: '2025-07-04' }));
    const first = await ask('?date=2025-07-04', kv, f);
    const second = await ask('?date=2025-07-04', kv, f);
    expect(first.headers.get('X-Apod-Source')).toBe('nasa');
    expect(second.headers.get('X-Apod-Source')).toBe('cache');
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]![0])).toMatch(/\/apod-basic\/250704$/);
  });

  it('3: stops a slow request', async () => {
    const slow = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_ok, fail) => init!.signal!.addEventListener('abort', () => fail(init!.signal!.reason))),
    );
    const res = await ask('?date=2025-07-04', fakeKv(), slow, { timeoutMs: 20 });
    expect(res.status).toBe(503);
  });

  it.each([400, 404, 500, 503])('4: does not store an HTTP %i answer', async (status) => {
    const kv = fakeKv();
    await ask('?date=2025-07-04', kv, reply({}, status));
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('4b: does not store a 200 answer with the wrong shape', async () => {
    const kv = fakeKv();
    const res = await ask('?date=2025-07-04', kv, reply({ hello: 1 }));
    expect(res.status).toBe(503);
    expect(kv.put).not.toHaveBeenCalled();
  });
});

describe('fallbacks', () => {
  it('5: shows the most recent entry when today fails', async () => {
    const res = await ask('', fakeKv({ 'apod:v1:latest': stored('2026-12-27') }), down());
    expect(res.headers.get('X-Apod-Source')).toBe('latest');
    expect((await res.json()).date).toBe('2026-12-27');
  });

  it("5b: shows yesterday's entry before NASA posts today's", async () => {
    const f = reply({}, 404);
    const res = await ask('', fakeKv({ 'apod:v1:latest': stored('2026-12-28') }), f);
    expect((await res.json()).date).toBe('2026-12-28');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("5c: asks for NASA's newest entry when today is missing and the cache is empty", async () => {
    const f = vi.fn<typeof fetch>(async (url) =>
      String(url).includes('per_page')
        ? new Response(JSON.stringify([nasa({ date: '2026-12-28' })]))
        : new Response('{}', { status: 404 }),
    );
    const res = await ask('', fakeKv(), f);
    expect(res.headers.get('X-Apod-Source')).toBe('latest');
    expect((await res.json()).date).toBe('2026-12-28');
  });

  it('6, 14: gives a clear 503 for a past date, with no upstream detail', async () => {
    const res = await ask('?date=2025-07-04', fakeKv(), down());
    const text = await res.text();
    expect(res.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ error: expect.any(String), retryAfterSeconds: 300 });
    expect(text).not.toContain('upstream detail');
  });

  it('7: returns a random cached entry', async () => {
    const res = await ask('?random=1', fakeKv({ [dateKey('2020-01-01')]: stored('2020-01-01') }), down());
    expect(res.headers.get('X-Apod-Source')).toBe('random');
  });

  it.each(['', '?random=1'])('8: gives 503 for "%s" when the cache is empty and NASA is down', async (q) => {
    expect((await ask(q, fakeKv(), down())).status).toBe(503);
  });
});

describe('input', () => {
  it.each(['1995-06-15', '2027-01-15', '2026-13-40', '2025-02-30', 'abc', '../../etc', '1'.repeat(2000), ''])(
    '9, 10, 11: rejects date "%.20s"',
    async (date) => {
      const f = reply(nasa());
      expect((await ask(`?date=${date}`, fakeKv(), f)).status).toBe(400);
      expect(f).not.toHaveBeenCalled();
    },
  );

  it('12: uses the US Eastern date, in winter and in summer', () => {
    expect(easternToday(new Date('2026-12-30T04:00:00Z'))).toBe('2026-12-29');
    expect(easternToday(new Date('2026-07-05T03:30:00Z'))).toBe('2026-07-04');
    expect(easternToday(new Date('2026-07-05T04:30:00Z'))).toBe('2026-07-05');
  });

  it("12b: gives today's entry to a visitor who is already on the next day", async () => {
    const f = reply(nasa());
    const res = await ask('?date=2026-12-30', fakeKv(), f);
    expect((await res.json()).date).toBe('2026-12-29');
    expect(String(f.mock.calls[0]![0])).toMatch(/\/261229$/);
  });
});

describe('limits and the daily job', () => {
  it('13: still answers when KV writes and reads fail', async () => {
    const kv = fakeKv();
    kv.put.mockRejectedValue(new Error('daily limit'));
    kv.get.mockRejectedValue(new Error('daily limit'));
    expect((await ask('?date=2025-07-04', kv, reply(nasa({ date: '2025-07-04' })))).status).toBe(200);
  });

  it('16: retries after a failure, then stops when today is stored', async () => {
    const kv = fakeKv();
    expect(await prefillToday({ kv, now: NOW, fetch: down() })).toBe('not stored');
    expect(await prefillToday({ kv, now: NOW, fetch: reply(nasa()) })).toBe('stored');
    const f = reply(nasa());
    expect(await prefillToday({ kv, now: NOW, fetch: f })).toBe('cached');
    expect(f).not.toHaveBeenCalled();
    expect((await kv.get('apod:v1:latest')).date).toBe('2026-12-29');
  });

  it('24: sets the browser cache by age', async () => {
    const cache = async (q: string, kv: KvStore, f: typeof fetch) => (await ask(q, kv, f)).headers.get('Cache-Control');
    expect(await cache('?date=2025-07-04', fakeKv(), reply(nasa({ date: '2025-07-04' })))).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(await cache('', fakeKv(), reply(nasa()))).toBe('public, max-age=3600');
    expect(await cache('', fakeKv({ 'apod:v1:latest': stored('2026-12-27') }), down())).toBe('no-store');
    expect(await cache('?date=2025-07-04', fakeKv(), reply({}, 404))).toBe('no-store');
  });

  it('23: says when NASA has no entry for a date', async () => {
    const res = await ask('?date=1995-06-18', fakeKv(), reply({}, 404));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('NASA has no entry for this date.');
  });
});

describe('normalize', () => {
  it('15, 17, 20: gives the old field shape with plain text', () => {
    expect(normalize(nasa())).toMatchObject({
      date: '2026-12-29',
      title: 'Rings & Moons',
      media_type: 'image',
      url: `${ASSETS}/uranus.jpg`,
      hdurl: `${ASSETS}/uranus.jpg`,
      explanation: 'See Webb, it\u2019s big.',
      copyright: 'Ann Lee',
    });
  });

  it('uses null for an empty credit, and keeps a colon that is not a label', () => {
    expect(normalize(nasa({ credit: '' })).copyright).toBeNull();
    expect(normalize(nasa({ credit: 'Image: NASA' })).copyright).toBe('Image: NASA');
  });

  it('cleans the odd markup found in 400 real entries', () => {
    const entry = normalize(
      nasa({
        explanation: 'Text.<br><br><b style="color: initial">Tomorrow\'s picture: </b><span>lumpy Earth</span>',
        credit: '<b> Credits: </b> Jeff Dai ( <a href="https://twan.example/">TWAN</a> )',
      }),
    );
    expect(entry).toMatchObject({ explanation: 'Text.', copyright: 'Jeff Dai (TWAN)' });
  });

  it('18: finds the .mp4 file', () => {
    const entry = normalize(
      nasa({
        media_type: 'video',
        basic_html: `<video controls title=""><source src="${ASSETS}/wind.mp4" type="video/mp4"></video>`,
      }),
    );
    expect(entry).toMatchObject({ media_type: 'video', url: `${ASSETS}/wind.mp4` });
  });

  it('19: turns a YouTube link with no scheme into the privacy-friendly player', () => {
    const entry = normalize(
      nasa({
        media_type: 'video',
        hdurl: `${ASSETS}/misc/news-thumbnail.png`,
        basic_html: '<iframe width="960" src="//www.youtube.com/embed/abc?rel=0"></iframe>',
      }),
    );
    expect(entry).toMatchObject({
      media_type: 'video',
      url: 'https://www.youtube-nocookie.com/embed/abc?rel=0',
      hdurl: null,
    });
  });

  it.each([
    ['22: a lost picture', { hdurl: `${ASSETS}/misc/news-thumbnail.png` }],
    ['S5: an unknown player', { media_type: 'video', basic_html: '<iframe src="https://evil.example/"></iframe>' }],
    ['a web page in an iframe', { media_type: 'iframe', basic_html: '<iframe src="https://earth.example/">' }],
    ['a picture on another host', { hdurl: 'https://evil.example/a.jpg' }],
  ])('%s becomes "other"', (_name, over) => {
    expect(normalize(nasa(over))).toMatchObject({
      media_type: 'other',
      url: 'https://science.nasa.gov/image-article/rings/',
    });
  });

  it('21, S6: keeps safe links and removes everything else', () => {
    expect(sanitizeHtml('<a href="https://a.example/?x=1&amp;y=2" onclick="x()">A</a>')).toBe(
      '<a href="https://a.example/?x=1&amp;y=2" target="_blank" rel="noopener">A</a>',
    );
    const dirty = sanitizeHtml(
      '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">J</a><b onmouseover="x()">B<i>I</b>&lt;script&gt;<svg/onload=x><script>open',
    );
    expect(dirty).toBe('J<b>B<i>I</i></b>&lt;script&gt;');
  });
});

describe('worker entry', () => {
  const env = (success = true) => ({
    ASSETS: { fetch: vi.fn(async () => new Response('asset', { status: 404 })) },
    APOD_CACHE: fakeKv({ [dateKey('2025-07-04')]: stored('2025-07-04') }),
    API_LIMIT: { limit: vi.fn(async () => ({ success })) },
    CONTACT_LIMIT: { limit: vi.fn(async () => ({ success })) },
    EMAIL: { send: vi.fn(async () => ({})) },
  });
  const req = (path: string, init?: RequestInit) => new Request(`https://nicledoux.dev${path}`, init);

  it('sends other paths to the static files', async () => {
    const e = env();
    expect(await (await worker.fetch(req('/nope'), e)).text()).toBe('asset');
    expect(e.API_LIMIT.limit).not.toHaveBeenCalled();
  });

  it('serves the API, refuses other methods, and limits each visitor', async () => {
    expect((await worker.fetch(req('/api/apod?date=2025-07-04'), env())).status).toBe(200);
    const post = await worker.fetch(req('/api/apod', { method: 'POST' }), env());
    expect([post.status, post.headers.get('Allow')]).toEqual([405, 'GET, HEAD']);
    const limited = await worker.fetch(req('/api/apod'), env(false));
    expect([limited.status, limited.headers.get('Retry-After')]).toEqual([429, '60']);
  });

  it('gives errors the fields that APOD 1.0 shows', async () => {
    expect(await errorResponse(404, 'Nothing here.').json()).toMatchObject({
      title: 'No picture to show',
      explanation: 'Nothing here.',
      copyright: null,
    });
  });
});
