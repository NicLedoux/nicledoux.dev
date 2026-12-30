// GET /api/apod: NASA's Astronomy Picture of the Day, cached in Workers KV (spec §4a-4c).
import { addDays, easternToday, FIRST_DATE, isRealDate } from './dates';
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

type Source = 'cache' | 'nasa' | 'latest' | 'random';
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

const unavailable = (date: string) =>
  errorResponse(503, 'NASA is not answering right now. Try again in a few minutes.', date, RETRY_AFTER_SECONDS);

export async function handleApod(url: URL, deps: ApodDeps): Promise<Response> {
  const { kv } = deps;
  const today = easternToday(deps.now ?? new Date());

  if (url.searchParams.get('random') === '1') {
    const entry = await randomCached(kv);
    return entry ? entryResponse(entry, 'random', today) : unavailable(today);
  }

  const asked = url.searchParams.get('date') ?? today;
  if (!isRealDate(asked)) return errorResponse(400, 'Use a real date, written as YYYY-MM-DD.');
  // Visitors east of New York can already be on the next calendar day. Give them today's entry.
  if (asked < FIRST_DATE || asked > addDays(today, 1))
    return errorResponse(400, `Pick a date from ${FIRST_DATE} to today.`, asked);
  const date = asked > today ? today : asked;

  const cached = await read(kv, DATE_PREFIX + date);
  if (cached) return entryResponse(cached, 'cache', today);

  const result = await askNasaForDate(date, deps);
  if (result.status === 'ok') {
    await save(kv, result.entry, date === today);
    return entryResponse(result.entry, 'nasa', today);
  }
  if (date !== today)
    return result.status === 'missing'
      ? errorResponse(404, 'NASA has no entry for this date.', date)
      : unavailable(date);

  // Today: show the most recent entry instead of an error.
  const latest = await read(kv, LATEST_KEY);
  if (result.status === 'failed' || latest?.date === addDays(today, -1))
    return latest ? entryResponse(latest, 'latest', today) : unavailable(date);

  // NASA has not posted today's entry yet, and the cache is behind: ask for NASA's newest one.
  const newest = await askNasa('?per_page=1', deps);
  if (newest.status === 'ok') {
    await save(kv, newest.entry, true);
    return entryResponse(newest.entry, 'latest', today);
  }
  return latest ? entryResponse(latest, 'latest', today) : unavailable(date);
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
