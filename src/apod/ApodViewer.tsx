import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ApodEntry } from '../worker/normalize';
import { addDays, easternToday, FIRST_DATE, isRealDate } from './dates';
import { IMAGE_SIZES, screenImage, tinyImage } from './images';
import type { ApodPageData } from './pageData';
import { altText } from './share';

const SITE_TITLE = 'NASA Picture of the Day · Nic Ledoux';
// NASA lost many of the pictures from before this date, so "Surprise me" starts here.
const SURPRISE_FROM = '2003-01-01';

export type View =
  | { status: 'entry'; entry: ApodEntry; latest: boolean; badDate: boolean }
  | { status: 'gap'; date: string }
  | { status: 'unavailable'; date: string };

const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

const dateInUrl = () => new URLSearchParams(location.search).get('date');
const viewDate = (view: View) => (view.status === 'entry' ? view.entry.date : view.date);

async function getView(date: string | null, signal: AbortSignal): Promise<View> {
  const today = easternToday(new Date());
  const ask = (d: string | null) => fetch(d ? `/api/apod?date=${encodeURIComponent(d)}` : '/api/apod', { signal });
  try {
    let res = await ask(date);
    const badDate = res.status === 400;
    if (badDate) res = await ask(null);
    if (res.ok)
      return {
        status: 'entry',
        entry: await res.json(),
        latest: res.headers.get('X-Apod-Source') === 'latest',
        badDate,
      };
    if (res.status === 404 && date) return { status: 'gap', date };
  } catch (error) {
    if (signal.aborted) throw error;
  }
  return { status: 'unavailable', date: date && isRealDate(date) ? date : today };
}

/** A random date with a picture. If NASA is down, a random saved entry. */
async function getSurprise(signal: AbortSignal): Promise<View> {
  const days = Math.floor((Date.parse(easternToday(new Date())) - Date.parse(SURPRISE_FROM)) / 86_400_000);
  for (let tries = 0; tries < 3; tries++) {
    const view = await getView(addDays(SURPRISE_FROM, Math.floor(Math.random() * days)), signal);
    if (view.status === 'unavailable') break;
    if (view.status === 'entry' && view.entry.media_type !== 'other') return view;
  }
  return getSaved(signal);
}

async function getSaved(signal: AbortSignal): Promise<View> {
  try {
    const res = await fetch('/api/apod?random=1', { signal });
    if (res.ok) return { status: 'entry', entry: await res.json(), latest: false, badDate: false };
  } catch (error) {
    if (signal.aborted) throw error;
  }
  return { status: 'unavailable', date: easternToday(new Date()) };
}

/** The entry that the Worker put in the page, or an API request if NASA was slow. */
export async function getFirstView(data: ApodPageData | null): Promise<View> {
  if (!data) return getView(dateInUrl(), new AbortController().signal);
  return 'gap' in data ? { status: 'gap', date: data.gap } : { status: 'entry', ...data };
}

export function ApodViewer({ first }: { first: View }) {
  const [view, setView] = useState(first);
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);

  /** Only the last request may change the view. */
  const run = useCallback(async (get: (signal: AbortSignal) => Promise<View>) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const next = await get(controller.signal);
      if (controller.signal.aborted) return null;
      setView(next);
      setLoading(false);
      return next;
    } catch {
      return null; // A newer request replaced this one.
    }
  }, []);

  const goTo = useCallback(
    (date: string) => {
      history.pushState(null, '', `?date=${date}`);
      void run((signal) => getView(date, signal));
    },
    [run],
  );

  const showAndLink = async (get: (signal: AbortSignal) => Promise<View>) => {
    const next = await run(get);
    if (next?.status === 'entry') history.pushState(null, '', `?date=${next.entry.date}`);
  };

  // Where Previous and Next start from. It moves at once, so fast clicks count each day.
  const target = useRef('');
  const newest = view.status === 'entry' && view.latest ? view.entry.date : easternToday(new Date());
  const current = viewDate(view);
  useEffect(() => {
    if (!loading) target.current = current;
  }, [current, loading]);

  const step = useCallback(
    (days: number) => {
      const date = addDays(target.current || current, days);
      if (date < FIRST_DATE || date > newest) return;
      target.current = date;
      goTo(date);
    },
    [current, goTo, newest],
  );

  useEffect(() => {
    const onBack = () => void run((signal) => getView(dateInUrl(), signal));
    addEventListener('popstate', onBack);
    return () => removeEventListener('popstate', onBack);
  }, [run]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const busy = event.target instanceof Element && event.target.closest('input, video, dialog');
      if (busy || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (event.repeat) return; // One press is one day.
      step(event.key === 'ArrowLeft' ? -1 : 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [step]);

  useEffect(() => {
    document.title = view.status === 'entry' ? `${view.entry.title} · ${SITE_TITLE}` : SITE_TITLE;
  }, [view]);

  const entry = view.status === 'entry' ? view.entry : null;
  let announce = '';
  if (loading) announce = 'Loading.';
  else if (entry) announce = `${entry.title}, ${longDate(entry.date)}`;

  return (
    <div className="apod">
      <p className="visually-hidden" role="status">
        {announce}
      </p>
      {view.status === 'entry' && view.badDate && (
        <p className="apod-notice">
          That link doesn&rsquo;t have a date I can use, so here&rsquo;s today&rsquo;s picture.
        </p>
      )}
      {view.status === 'entry' && view.latest && (
        <p className="apod-notice">
          Today&rsquo;s picture isn&rsquo;t ready yet. This is the most recent one, from {longDate(view.entry.date)}.
        </p>
      )}

      <div className="apod-stage" aria-busy={loading}>
        {entry && <Media key={entry.date} entry={entry} shown={view === first} />}
        {view.status === 'gap' && (
          <Message title="No picture for this date">
            NASA&rsquo;s archive has nothing for {longDate(view.date)}. Try the day before or after.
          </Message>
        )}
        {view.status === 'unavailable' && (
          <Message title="NASA isn’t answering right now">
            I don&rsquo;t have {longDate(view.date)} saved, so there&rsquo;s nothing to show yet.
            <button type="button" className="apod-button" onClick={() => void showAndLink(getSaved)}>
              Show a random saved picture
            </button>
          </Message>
        )}
        {loading && <span className="apod-spinner" aria-hidden="true" />}
      </div>

      <div className="apod-controls" role="group" aria-label="Choose a picture">
        <StepButton onClick={() => step(-1)} off={current <= FIRST_DATE}>
          <span aria-hidden="true">←</span> Previous
        </StepButton>
        <DatePicker key={current} value={current} max={newest} onPick={goTo} />
        <StepButton onClick={() => step(1)} off={current >= newest}>
          Next <span aria-hidden="true">→</span>
        </StepButton>
        <button type="button" className="apod-button apod-surprise" onClick={() => void showAndLink(getSurprise)}>
          Surprise me
        </button>
      </div>

      {entry && (
        <article className="apod-text">
          <p className="mono apod-date">
            <time dateTime={entry.date}>{longDate(entry.date)}</time>
          </p>
          <h2>{entry.title}</h2>
          {/* The Worker rebuilds this HTML from an allowlist (src/worker/normalize.ts). */}
          <div className="apod-explanation" dangerouslySetInnerHTML={{ __html: entry.explanation_html }} />
          <p className="apod-credit">
            {entry.copyright && (
              <>
                {entry.media_type === 'video' ? 'Video' : 'Image'}: {entry.copyright}.{' '}
              </>
            )}
            <a href={entry.permalink} target="_blank" rel="noopener">
              View on NASA
            </a>
          </p>
        </article>
      )}
    </div>
  );
}

function StepButton({ off, onClick, children }: { off: boolean; onClick: () => void; children: ReactNode }) {
  // aria-disabled keeps keyboard focus on the button at the last day.
  return (
    <button type="button" className="apod-button" aria-disabled={off} onClick={off ? undefined : onClick}>
      {children}
    </button>
  );
}

function DatePicker({ value, max, onPick }: { value: string; max: string; onPick: (date: string) => void }) {
  const [draft, setDraft] = useState(value);
  const usable = (date: string) => isRealDate(date) && date >= FIRST_DATE && date <= max && date !== value;
  // The calendar sends one change. Typing sends one for each key, so typed dates wait for Enter.
  const typing = useRef(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (usable(draft)) onPick(draft);
      }}
    >
      <label className="visually-hidden" htmlFor="apod-date">
        Date
      </label>
      <input
        id="apod-date"
        type="date"
        className="mono"
        min={FIRST_DATE}
        max={max}
        value={draft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          } else if (event.key !== 'Tab') typing.current = true;
        }}
        onPointerDown={() => (typing.current = false)}
        onChange={(event) => {
          setDraft(event.target.value);
          if (!typing.current && usable(event.target.value)) onPick(event.target.value);
        }}
      />
    </form>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="apod-message">
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  );
}

/** shown: the HTML already had this picture, so it must not fade in again. */
function Media({ entry, shown }: { entry: ApodEntry; shown: boolean }) {
  if (entry.media_type === 'image') return <Picture entry={entry} shown={shown} />;
  if (entry.media_type === 'video')
    return /\.(mp4|webm|ogg)(\?|$)/i.test(entry.url) ? (
      <video controls playsInline preload="metadata" src={entry.url} poster={entry.hdurl ?? undefined} />
    ) : (
      <iframe
        src={entry.url}
        title={entry.title}
        allow="fullscreen; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    );
  return (
    <Message title="This one can’t be shown here">
      NASA&rsquo;s archive has the description below, but not the original picture.{' '}
      <a href={entry.permalink} target="_blank" rel="noopener">
        See the entry on NASA
      </a>
    </Message>
  );
}

function Picture({ entry, shown }: { entry: ApodEntry; shown: boolean }) {
  const [loaded, setLoaded] = useState(shown);
  const [resizerFailed, setResizerFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const full = entry.hdurl ?? entry.url;
  const image = resizerFailed ? { src: full } : screenImage(full);
  const tiny = tinyImage(full);
  const alt = altText(entry);

  return (
    <>
      <button type="button" className="apod-picture" onClick={() => setOpen(true)}>
        {!loaded && tiny && !resizerFailed && <img className="apod-tiny" src={tiny} alt="" />}
        <img
          {...image}
          sizes={IMAGE_SIZES}
          alt={alt}
          fetchPriority="high"
          className={loaded ? 'is-loaded' : undefined}
          onLoad={() => setLoaded(true)}
          onError={() => setResizerFailed(true)}
        />
        <span className="apod-hint" aria-hidden="true">
          Full size
        </span>
        <span className="visually-hidden">Open full size</span>
      </button>
      {open && <FullSize src={full} preview={image.src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

function FullSize(props: { src: string; preview: string; alt: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  // showModal() moves focus in. close() must run while the dialog is still in the page,
  // because it also returns focus to the picture. That is why this is a layout effect.
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="apod-full"
      aria-label="Full-size picture"
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      onClick={props.onClose}
    >
      {!ready && <img src={props.preview} alt="" />}
      <img src={props.src} alt={props.alt} hidden={!ready} onLoad={() => setReady(true)} />
      <button type="button" className="apod-button" onClick={props.onClose}>
        Close
      </button>
      {!ready && <p className="mono">Loading full size…</p>}
    </dialog>
  );
}
