// Maps NASA's apod-basic entry to the field shape of the retired API (spec §4c, ApodNormalize).
import { decodeHTML } from 'entities';

export interface NasaEntry {
  date: string;
  title: string;
  permalink: string;
  media_type: string;
  explanation: string;
  credit: string;
  alt?: string;
  hdurl: string;
  basic_html: string;
}

export interface ApodEntry {
  date: string;
  title: string;
  media_type: 'image' | 'video' | 'other';
  url: string;
  hdurl: string | null;
  explanation: string;
  explanation_html: string;
  copyright: string | null;
  alt: string;
  permalink: string;
}

const NASA_HOSTS = new Set(['assets.science.nasa.gov', 'science.nasa.gov']);
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'www.youtube-nocookie.com']);
const ALLOWED_TAGS = new Set(['a', 'b', 'strong', 'i', 'em']);

/** Returns the URL only if it is https (NASA writes some as "//host/path"). */
function httpsUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  const text = decodeHTML(raw).trim();
  try {
    const url = new URL(text.startsWith('//') ? `https:${text}` : text);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function nasaUrl(raw: string | undefined): string | null {
  const url = httpsUrl(raw);
  return url && NASA_HOSTS.has(url.hostname) ? url.href : null;
}

function attribute(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return match?.[1] ?? match?.[2];
}

/** The video file or the player embed. Only NASA, YouTube, and Vimeo are allowed (spec §7a). */
function videoUrl(html: string): string | null {
  for (const [tag] of html.matchAll(/<(?:video|source|iframe)\b[^>]*>/gi)) {
    const src = attribute(tag, 'src');
    if (!/^<iframe/i.test(tag)) {
      const file = nasaUrl(src);
      if (file) return file;
      continue;
    }
    const url = httpsUrl(src);
    if (!url) continue;
    if (YOUTUBE_HOSTS.has(url.hostname) && url.pathname.startsWith('/embed/')) {
      url.hostname = 'www.youtube-nocookie.com';
      return url.href;
    }
    if (url.hostname === 'player.vimeo.com') return url.href;
  }
  return null;
}

const dropScripts = (html: string) =>
  html.replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');

export function toPlainText(html: string): string {
  const text = dropScripts(html)
    .replace(/\s+/g, ' ')
    .replace(/<(?:br|\/?p)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return decodeHTML(text)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/ +([.,;:!?)])/g, '$1')
    .replace(/\( +/g, '(')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Rebuilds the HTML from an allowlist. All text is escaped again, and all attributes are dropped but href. */
export function sanitizeHtml(html: string): string {
  const open: string[] = [];
  let out = '';
  for (const part of dropScripts(html).split(/(<[^>]*>)/)) {
    const tag = part.match(/^<(\/?)([a-z][a-z0-9]*)\b[^>]*>$/i);
    if (!tag) {
      if (!/^<[^>]*>$/.test(part)) out += escapeHtml(decodeHTML(part));
      continue;
    }
    const name = tag[2]!.toLowerCase();
    if (name === 'br') out += '<br>';
    if (!ALLOWED_TAGS.has(name)) continue;
    if (tag[1]) {
      // Close the inner tags too, so the output is always balanced.
      if (!open.includes(name)) continue;
      let last;
      do {
        last = open.pop();
        out += `</${last}>`;
      } while (last !== name);
      continue;
    }
    if (name === 'a') {
      const href = httpsUrl(attribute(part, 'href'));
      if (!href || open.includes('a')) continue;
      out += `<a href="${escapeHtml(href.href)}" target="_blank" rel="noopener">`;
    } else {
      out += `<${name}>`;
    }
    open.push(name);
  }
  while (open.length) out += `</${open.pop()}>`;
  return out.trim();
}

function trimExplanation(html: string): string {
  return html
    .replace(/^\s*<(strong|b)\b[^>]*>\s*Explanation:?\s*<\/\1>:?\s*/i, '')
    .replace(
      /(?:\s*<br\s*\/?>)*\s*<(strong|b)\b[^>]*>\s*Tomorrow(?:'|’|&#0?39;|&rsquo;|&#8217;)s picture[\s\S]*$/i,
      '',
    );
}

export function normalize(entry: NasaEntry): ApodEntry {
  // Where NASA lost the original picture, the API sends a generic thumbnail.
  const picture = entry.hdurl?.includes('news-thumbnail') ? null : nasaUrl(entry.hdurl);
  const video = videoUrl(entry.basic_html ?? '');
  const permalink = nasaUrl(entry.permalink) ?? 'https://science.nasa.gov/apod/';
  const explanation = trimExplanation(entry.explanation ?? '');
  const credit = toPlainText(entry.credit ?? '').replace(/^[^:;]{0,40}\b(?:credits?|copyright)\b[^:;]{0,40}:\s*/i, '');

  let media: Pick<ApodEntry, 'media_type' | 'url' | 'hdurl'>;
  if (entry.media_type !== 'image' && video) media = { media_type: 'video', url: video, hdurl: picture };
  else if (entry.media_type === 'image' && picture) media = { media_type: 'image', url: picture, hdurl: picture };
  else media = { media_type: 'other', url: permalink, hdurl: null };

  return {
    date: entry.date,
    title: toPlainText(entry.title),
    ...media,
    explanation: toPlainText(explanation),
    explanation_html: sanitizeHtml(explanation),
    copyright: credit || null,
    alt: toPlainText(entry.alt ?? ''),
    permalink,
  };
}
