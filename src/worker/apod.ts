// GET /api/apod: NASA's Astronomy Picture of the Day, cached in Workers KV (spec §4a-4c).
import { addDays, easternToday, FIRST_DATE, isRealDate } from '../apod/dates';
import type { ApodPageData } from '../apod/pageData';
import { normalize, type ApodEntry, type NasaEntry } from './normalize';

const UPSTREAM = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic';
const TIMEOUT_MS = 8000;
const RETRY_AFTER_SECONDS = 300;
// Change the version if the stored shape changes. Old entries are then ignored.
const DATE_PREFIX = 'apod:v1:date:';
const LATEST_KEY = 'apod:v1:latest';

/** The parts of Workers KV that this file uses. */
export interface KvStore {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  list(options: { prefix: string; cursor?: string }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

export interface ApodDeps {
  kv: KvStore;
  now?: Date;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export type Source = 'cache' | 'nasa' | 'latest' | 'random';
type Lookup =
  { status: 200; entry: ApodEntry; source: Source } | { status: 400 | 404 | 503; error: string; date: string | null };
type Upstream = { status: 'ok'; entry: ApodEntry } | { status: 'missing' } | { status: 'failed' };

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

/** The title and explanation let APOD 1.0 show the message. It does not check the status code. */
export function errorResponse(
  status: number,
  error: string,
  date: string | null = null,
  retryAfterSeconds?: number,
): Response {
  return json(
    {
      error,
      ...(retryAfterSeconds && { retryAfterSeconds }),
      title: 'No picture to show',
      date,
      media_type: 'none',
      explanation: error,
      copyright: null,
    },
    status,
    {
      'Cache-Control': 'no-store',
      ...(retryAfterSeconds && { 'Retry-After': String(retryAfterSeconds) }),
    },
  );
}

function entryResponse(entry: ApodEntry, source: Source, today: string): Response {
  let cacheControl = 'no-store';
  if (source === 'cache' || source === 'nasa')
    cacheControl = entry.date < today ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  return json(entry, 200, { 'Cache-Control': cacheControl, 'X-Apod-Source': source });
}

async function askNasa(path: string, deps: ApodDeps): Promise<Upstream> {
  try {
    const res = await (deps.fetch ?? fetch)(`${UPSTREAM}${path}`, {
      signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS),
    });
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as NasaEntry | NasaEntry[];
    const entry = Array.isArray(body) ? body[0] : body;
    if (!entry || !isRealDate(entry.date) || !entry.title) throw new Error('unexpected body');
    return { status: 'ok', entry: normalize(entry) };
  } catch (error) {
    console.error('apod: NASA request failed', path, String(error));
    return { status: 'failed' };
  }
}

const askNasaForDate = (date: string, deps: ApodDeps) => askNasa(`/${date.slice(2).replaceAll('-', '')}`, deps);

async function read(kv: KvStore, key: string): Promise<ApodEntry | null> {
  try {
    return (await kv.get(key, 'json')) as ApodEntry | null;
  } catch (error) {
    console.error('apod: KV read failed', key, String(error));
    return null;
  }
}

/** A failed write (for example, the daily limit) must not fail the request. */
async function save(kv: KvStore, entry: ApodEntry, isLatest: boolean): Promise<void> {
  const value = JSON.stringify(entry);
  try {
    await kv.put(DATE_PREFIX + entry.date, value);
    if (isLatest) await kv.put(LATEST_KEY, value);
  } catch (error) {
    console.error('apod: KV write failed', entry.date, String(error));
  }
}

async function randomCached(kv: KvStore): Promise<ApodEntry | null> {
  try {
    const names: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await kv.list({ prefix: DATE_PREFIX, cursor });
      names.push(...page.keys.map((k) => k.name));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    const name = names[Math.floor(Math.random() * names.length)];
    return name ? await read(kv, name) : null;
  } catch (error) {
    console.error('apod: KV list failed', String(error));
    return null;
  }
}

const unavailable = (date: string): Lookup => ({
  status: 503,
  error: 'NASA is not answering right now. Try again in a few minutes.',
  date,
});

/** Finds one entry. No date means today. */
async function lookUp(asked: string | null, today: string, deps: ApodDeps): Promise<Lookup> {
  const { kv } = deps;
  const invalid = (error: string, date: string | null = null): Lookup => ({ status: 400, error, date });
  if (asked !== null && !isRealDate(asked)) return invalid('Use a real date, written as YYYY-MM-DD.');
  // Visitors east of New York can already be on the next calendar day. Give them today's entry.
  if (asked && (asked < FIRST_DATE || asked > addDays(today, 1)))
    return invalid(`Pick a date from ${FIRST_DATE} to today.`, asked);
  const date = !asked || asked > today ? today : asked;

  const cached = await read(kv, DATE_PREFIX + date);
  if (cached) return { status: 200, entry: cached, source: 'cache' };

  const result = await askNasaForDate(date, deps);
  if (result.status === 'ok') {
    await save(kv, result.entry, date === today);
    return { status: 200, entry: result.entry, source: 'nasa' };
  }
  if (date !== today)
    return result.status === 'missing'
      ? { status: 404, error: 'NASA has no entry for this date.', date }
      : unavailable(date);

  // Today: show the most recent entry instead of an error.
  const latest = await read(kv, LATEST_KEY);
  const fallback: Lookup = latest ? { status: 200, entry: latest, source: 'latest' } : unavailable(date);
  if (result.status === 'failed' || latest?.date === addDays(today, -1)) return fallback;

  // NASA has not posted today's entry yet, and the cache is behind: ask for NASA's newest one.
  const newest = await askNasa('?per_page=1', deps);
  if (newest.status !== 'ok') return fallback;
  await save(kv, newest.entry, true);
  return { status: 200, entry: newest.entry, source: 'latest' };
}

export async function handleApod(url: URL, deps: ApodDeps): Promise<Response> {
  const today = easternToday(deps.now ?? new Date());
  let found: Lookup;
  if (url.searchParams.get('random') === '1') {
    const entry = await randomCached(deps.kv);
    found = entry ? { status: 200, entry, source: 'random' } : unavailable(today);
  } else {
    found = await lookUp(url.searchParams.get('date'), today, deps);
  }
  if (found.status === 200) return entryResponse(found.entry, found.source, today);
  return errorResponse(found.status, found.error, found.date, found.status === 503 ? RETRY_AFTER_SECONDS : undefined);
}

/** Data for the first view of the 2.0 page, so the browser does not need a second request. */
export async function loadPageData(url: URL, deps: ApodDeps): Promise<ApodPageData | null> {
  const today = easternToday(deps.now ?? new Date());
  const asked = url.searchParams.get('date');
  let found = await lookUp(asked, today, deps);
  const badDate = found.status === 400;
  if (badDate) found = await lookUp(null, today, deps);
  if (found.status === 200) return { entry: found.entry, latest: found.source === 'latest', badDate };
  if (found.status === 404) return { gap: found.date! };
  return null;
}

/** Cron job: store today's entry before the first visitor asks. A later run tries again after a failure. */
export async function prefillToday(deps: ApodDeps): Promise<'cached' | 'stored' | 'not stored'> {
  const today = easternToday(deps.now ?? new Date());
  if (await read(deps.kv, DATE_PREFIX + today)) return 'cached';
  const result = await askNasaForDate(today, deps);
  if (result.status !== 'ok') return 'not stored';
  await save(deps.kv, result.entry, true);
  return 'stored';
}
